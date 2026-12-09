import express from 'express';
import cors from 'cors';
import sql from 'mssql';
import 'dotenv/config';

const app = express();
const port = process.env.PORT || 8080;

const currentTable = '[BIOP].[dbo].[DeviceData]';
const historyTable = '[BIOP].[dbo].[DeviceRecords]';
const snapshotIntervalMs = 60 * 1000;

app.use(cors({
  origin: [
    'http://localhost:5173',
    'https://ktiexim.com',
    'http://ktiexim.com',
    process.env.FRONTEND_URL,
  ].filter(Boolean),
}));

app.use(express.json());

function parseSqlServer(rawServer) {
  const normalized = String(rawServer || 'localhost\\SQLEXPRESS');

  if (normalized.includes(',')) {
    const [serverName, portText] = normalized.split(',');
    const port = Number(portText);

    return {
      serverName,
      instanceName: undefined,
      port: Number.isFinite(port) ? port : undefined,
    };
  }

  const [serverName, instanceName] = normalized.split('\\');

  return {
    serverName,
    instanceName: instanceName || undefined,
    port: undefined,
  };
}

const { serverName, instanceName, port: sqlPort } = parseSqlServer(process.env.SQL_SERVER || 'localhost\\SQLEXPRESS');
const sqlPassword = process.env.SQL_PASSWORD;

if (!sqlPassword || sqlPassword === 'your_password') {
  console.warn('SQL_PASSWORD is not set to a real SQL Server password.');
}

const sqlConfig = {
  server: serverName,
  port: sqlPort,
  database: process.env.SQL_DATABASE || 'BIOP',
  user: process.env.SQL_USER || 'sa',
  password: sqlPassword || '',
  options: {
    encrypt: process.env.SQL_ENCRYPT === 'true',
    trustServerCertificate: process.env.SQL_TRUST_CERT !== 'false',
    ...(instanceName ? { instanceName } : {}),
  },
};

let poolPromise;
let currentTableIdInfoPromise;

function getPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(sqlConfig).connect().catch((error) => {
      poolPromise = undefined; // retry on the next request instead of failing forever
      throw error;
    });
  }
  return poolPromise;
}

function readField(source, ...keys) {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null && source[key] !== '') {
      return source[key];
    }
  }
  return undefined;
}

function toNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

async function getCurrentTableIdInfo(pool) {
  if (!currentTableIdInfoPromise) {
    currentTableIdInfoPromise = pool.request().query(`
      SELECT
        COLUMNPROPERTY(OBJECT_ID('${currentTable}'), 'ID', 'IsIdentity') AS is_identity
    `).then((result) => result.recordset[0] || { is_identity: 0 })
      .catch((error) => {
        currentTableIdInfoPromise = undefined;
        throw error;
      });
  }

  return currentTableIdInfoPromise;
}

function formatIstTimestamp(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(safeDate);

  const valueByType = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
  return `${valueByType.year}-${valueByType.month}-${valueByType.day} ${valueByType.hour}:${valueByType.minute}:${valueByType.second}`;
}

function normalizeIncomingDevice(body) {
  const source = body?.data ?? body ?? {};
  const deviceId = readField(source, 'deviceId', 'device_id', 'id', 'ID');

  if (!deviceId) {
    throw new Error('deviceId is required');
  }

  return {
    deviceId: String(deviceId),
    signalStrength: toNumber(readField(source, 'signalStrength', 'signal_strength', 'Signal Strength')),
    batteryVoltage: toNumber(readField(source, 'batteryVoltage', 'battery_voltage', 'Battery Voltage')),
    valve3Status: readField(source, 'valve3Status', 'valve_3_status', 'Valve 3 Status') || 'Unknown',
    wastagePercentage: toNumber(readField(source, 'wastagePercentage', 'wastage_percentage', 'Wastage%', 'Wastage %')),
    alarmStatus: readField(source, 'alarmStatus', 'alarm_status', 'Alarm Status') || 'Normal',
    cycleCount: toNumber(readField(source, 'cycleCount', 'cycle_count', 'Cycle Count')),
    lastUpdated: formatIstTimestamp(readField(source, 'lastUpdated', 'last_updated', 'Last Updated')),
  };
}

function mapDeviceRow(row) {
  return {
    id: row.ID,
    signal_strength: row.signal_strength,
    last_updated: row.last_updated,
    battery_voltage: row.battery_voltage,
    valve_3_status: row.valve_3_status,
    wastage_percentage: row.wastage_percentage,
    alarm_status: row.alarm_status,
    cycle_count: row.cycle_count,
  };
}

async function upsertCurrentDevice(pool, device) {
  const idInfo = await getCurrentTableIdInfo(pool);
  const identityMode = Number(idInfo?.is_identity) === 1;
  const deviceIdIsNumeric = /^\d+$/.test(device.deviceId);

  if (identityMode && !deviceIdIsNumeric) {
    throw new Error('DeviceData.ID is an identity column, so deviceId must be numeric until the table is changed to NVARCHAR(50).');
  }

  const request = pool.request()
    .input('DeviceId', identityMode ? sql.Int : sql.NVarChar(50), identityMode ? Number(device.deviceId) : device.deviceId)
    .input('SignalStrength', sql.Int, device.signalStrength)
    .input('LastUpdated', sql.NVarChar(19), device.lastUpdated)
    .input('BatteryVoltage', sql.Decimal(10, 2), device.batteryVoltage)
    .input('Valve3Status', sql.NVarChar(50), device.valve3Status)
    .input('WastagePercent', sql.Decimal(10, 2), device.wastagePercentage)
    .input('AlarmStatus', sql.NVarChar(50), device.alarmStatus)
    .input('CycleCount', sql.Int, device.cycleCount);

  const mergeStatement = `
    MERGE ${currentTable} WITH (HOLDLOCK) AS target
    USING (
      SELECT
        @DeviceId AS ID,
        @SignalStrength AS SignalStrength,
        CONVERT(datetime2, @LastUpdated, 120) AS LastUpdated,
        @BatteryVoltage AS BatteryVoltage,
        @Valve3Status AS Valve3Status,
        @WastagePercent AS WastagePercent,
        @AlarmStatus AS AlarmStatus,
        @CycleCount AS CycleCount
    ) AS source
    ON target.[ID] = source.[ID]
    WHEN MATCHED THEN UPDATE SET
      [Signal Strength] = source.SignalStrength,
      [Last Updated] = source.LastUpdated,
      [Battery Voltage] = source.BatteryVoltage,
      [Valve 3 Status] = source.Valve3Status,
      [Wastage%] = source.WastagePercent,
      [Alarm Status] = source.AlarmStatus,
      [Cycle Count] = source.CycleCount
    WHEN NOT MATCHED THEN INSERT
      ([ID], [Signal Strength], [Last Updated], [Battery Voltage], [Valve 3 Status], [Wastage%], [Alarm Status], [Cycle Count])
    VALUES
      (source.ID, source.SignalStrength, source.LastUpdated, source.BatteryVoltage, source.Valve3Status, source.WastagePercent, source.AlarmStatus, source.CycleCount);
  `;

  if (identityMode) {
    try {
      await request.query(`
        SET IDENTITY_INSERT ${currentTable} ON;
        ${mergeStatement}
        SET IDENTITY_INSERT ${currentTable} OFF;
      `);
    } catch (error) {
      try {
        await pool.request().query(`SET IDENTITY_INSERT ${currentTable} OFF;`);
      } catch {
        // Ignore cleanup errors.
      }
      throw error;
    }
    return;
  }

  await request.query(mergeStatement);
}

async function snapshotCurrentDevices(pool) {
  await pool.request()
    .input('SnapshotTime', sql.NVarChar(19), formatIstTimestamp())
    .query(`
      INSERT INTO ${historyTable}
        ([DeviceID], [Signal Strength], [Last Updated], [Battery Voltage], [Valve 3 Status], [Wastage%], [Alarm Status], [Cycle Count])
      SELECT
        CAST([ID] AS NVARCHAR(50)),
        [Signal Strength],
        CONVERT(datetime2, @SnapshotTime, 120),
        [Battery Voltage],
        [Valve 3 Status],
        [Wastage%],
        [Alarm Status],
        [Cycle Count]
      FROM ${currentTable};
    `);
}

async function selectCurrentDevices(pool) {
  const result = await pool.request().query(`
    SELECT
      [ID],
      [Signal Strength] AS signal_strength,
      [Last Updated] AS last_updated,
      [Battery Voltage] AS battery_voltage,
      [Valve 3 Status] AS valve_3_status,
      [Wastage%] AS wastage_percentage,
      [Alarm Status] AS alarm_status,
      [Cycle Count] AS cycle_count
    FROM ${currentTable}
    ORDER BY [Last Updated] DESC, [ID] ASC;
  `);

  return result.recordset;
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/devices', async (req, res) => {
  try {
    const pool = await getPool();
    const rows = await selectCurrentDevices(pool);
    res.json(rows.map(mapDeviceRow));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch device list', message: error.message });
  }
});

app.get('/api/device/latest', async (req, res) => {
  try {
    const pool = await getPool();
    const deviceId = readField(req.query, 'deviceId', 'device_id');
    const request = pool.request();

    if (deviceId) {
      request.input('DeviceId', sql.NVarChar(50), String(deviceId));
    }

    const result = await request.query(
      deviceId
        ? ` 
          SELECT TOP (1)
            [ID],
            [Signal Strength] AS signal_strength,
            [Last Updated] AS last_updated,
            [Battery Voltage] AS battery_voltage,
            [Valve 3 Status] AS valve_3_status,
            [Wastage%] AS wastage_percentage,
            [Alarm Status] AS alarm_status,
            [Cycle Count] AS cycle_count
          FROM ${currentTable}
          WHERE [ID] = @DeviceId
          ORDER BY [Last Updated] DESC;
        `
        : `
          SELECT TOP (1)
            [ID],
            [Signal Strength] AS signal_strength,
            [Last Updated] AS last_updated,
            [Battery Voltage] AS battery_voltage,
            [Valve 3 Status] AS valve_3_status,
            [Wastage%] AS wastage_percentage,
            [Alarm Status] AS alarm_status,
            [Cycle Count] AS cycle_count
          FROM ${currentTable}
          ORDER BY [Last Updated] DESC, [ID] ASC;
        `
    );

    if (result.recordset.length === 0) {
      return res.status(404).json({ error: 'No device data found' });
    }

    res.json(mapDeviceRow(result.recordset[0]));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch device data', message: error.message });
  }
});

app.post('/api/device/insert', async (req, res) => {
  try {
    if (!sqlPassword || sqlPassword === 'your_password') {
      return res.status(500).json({
        error: 'SQL_PASSWORD is not configured',
        message: 'Set SQL_PASSWORD in .env to the real password for SQL login sa, then restart the backend.',
      });
    }

    const device = normalizeIncomingDevice(req.body);
    const pool = await getPool();

    await upsertCurrentDevice(pool, device);

    res.status(201).json({
      message: 'Device data saved successfully',
      data: device,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save device data', message: error.message });
  }
});


// ---- History table (DeviceRecords) ----
// GET /api/records?limit=100&deviceId=1
app.get('/api/records', async (req, res) => {
  try {
    const pool = await getPool();
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 5000);
    const deviceId = readField(req.query, 'deviceId', 'device_id');
    const request = pool.request().input('Limit', sql.Int, limit);
    if (deviceId) request.input('DeviceId', sql.NVarChar(50), String(deviceId));

    const result = await request.query(`
      SELECT TOP (@Limit)
        [DeviceID] AS id,
        [Signal Strength] AS signal_strength,
        [Last Updated] AS last_updated,
        [Battery Voltage] AS battery_voltage,
        [Valve 3 Status] AS valve_3_status,
        [Wastage%] AS wastage_percentage,
        [Alarm Status] AS alarm_status,
        [Cycle Count] AS cycle_count
      FROM ${historyTable}
      ${deviceId ? 'WHERE [DeviceID] = @DeviceId' : ''}
      ORDER BY [Last Updated] DESC;
    `);
    res.json(result.recordset);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch records', message: error.message });
  }
});

// POST /api/records  -> insert one row straight into DeviceRecords (same body as /api/device/insert)
app.post('/api/records', async (req, res) => {
  try {
    const device = normalizeIncomingDevice(req.body);
    const pool = await getPool();
    await pool.request()
      .input('DeviceId', sql.NVarChar(50), device.deviceId)
      .input('SignalStrength', sql.Int, device.signalStrength)
      .input('LastUpdated', sql.NVarChar(19), device.lastUpdated)
      .input('BatteryVoltage', sql.Decimal(10, 2), device.batteryVoltage)
      .input('Valve3Status', sql.NVarChar(50), device.valve3Status)
      .input('WastagePercent', sql.Decimal(10, 2), device.wastagePercentage)
      .input('AlarmStatus', sql.NVarChar(50), device.alarmStatus)
      .input('CycleCount', sql.Int, device.cycleCount)
      .query(`
        INSERT INTO ${historyTable}
          ([DeviceID], [Signal Strength], [Last Updated], [Battery Voltage], [Valve 3 Status], [Wastage%], [Alarm Status], [Cycle Count])
        VALUES
          (@DeviceId, @SignalStrength, CONVERT(datetime2, @LastUpdated, 120), @BatteryVoltage, @Valve3Status, @WastagePercent, @AlarmStatus, @CycleCount);
      `);
    res.status(201).json({ message: 'Record saved successfully', data: device });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save record', message: error.message });
  }
});

if (!process.env.VERCEL) {
  setInterval(async () => {
    try {
      const pool = await getPool();
      const currentDevices = await selectCurrentDevices(pool);

      if (currentDevices.length === 0) {
        console.log('Snapshot skipped: no current device data available.');
        return;
      }

      await snapshotCurrentDevices(pool);
      console.log(`Snapshot stored for ${currentDevices.length} device(s) at ${formatIstTimestamp()}`);
    } catch (error) {
      console.error('Snapshot failed:', error.message);
    }
  }, snapshotIntervalMs);
}

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`Backend running on http://localhost:${port}`);
  });
}

export default app;
