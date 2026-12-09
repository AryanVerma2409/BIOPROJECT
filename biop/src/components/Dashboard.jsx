import { useEffect, useState } from 'react';
import '../styles/Dashboard.css';
import Header from './Header';
import MetricCard from './MetricCard';
import DataService from '../services/DataService';

const REFRESH_INTERVAL = 60000;

export default function Dashboard() {
  const [deviceData, setDeviceData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSyncLabel, setLastSyncLabel] = useState('Never');
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState(formatDateTime(new Date()));

  useEffect(() => {
    let isMounted = true;
    let intervalId;

    const loadData = async () => {
      try {
        setLoading(true);
        const data = await DataService.fetchLatestData();

        if (!isMounted) return;

        setDeviceData(data);
        setLastSyncLabel(new Date().toLocaleTimeString());
        setLastUpdatedLabel(formatDateTime(new Date()));
        setError(null);
      } catch (fetchError) {
        if (!isMounted) return;

        setError(fetchError.message);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadData();
    intervalId = setInterval(loadData, REFRESH_INTERVAL);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, []);

  return (
    <div className="dashboard-container">
      <Header
        lastUpdated={lastUpdatedLabel}
        deviceId={deviceData?.id || 'Loading...'}
        signalStrength={deviceData?.signal_strength || 0}
      />

      <main className="dashboard-main">
        {error && (
          <div className="error-banner">
            <span>⚠️ Connection error: {error}</span>
            <p>Retrying automatically...</p>
          </div>
        )}

        <div className="section-header">
          <h2>System Monitoring</h2>
          <span className={`update-indicator ${loading ? 'loading' : 'idle'}`}>
            {loading ? 'Updating...' : 'Live'}
          </span>
        </div>

        <div className="metrics-grid">
          <MetricCard
            title="Battery Voltage"
            value={deviceData?.battery_voltage ?? '--'}
            unit="V"
            icon="🔋"
            status={getVoltageStatus(deviceData?.battery_voltage)}
            trend="stable"
            color="blue"
            loading={loading}
          />

          <MetricCard
            title="Valve 3 Status"
            value={deviceData?.valve_3_status || 'Unknown'}
            unit=""
            icon="⚙️"
            status={deviceData?.valve_3_status === 'Active' ? 'success' : 'warning'}
            trend="stable"
            color="purple"
            loading={loading}
          />

          <MetricCard
            title="Wastage %"
            value={deviceData?.wastage_percentage ?? '--'}
            unit="%"
            icon="📊"
            status={getWastageStatus(deviceData?.wastage_percentage)}
            trend="stable"
            color="orange"
            loading={loading}
          />

          <MetricCard
            title="Alarm Status"
            value={deviceData?.alarm_status || 'OK'}
            unit=""
            icon="🚨"
            status={deviceData?.alarm_status === 'Normal' ? 'success' : 'error'}
            trend="stable"
            color="red"
            loading={loading}
          />

          <MetricCard
            title="Cycle Count"
            value={deviceData?.cycle_count ?? '--'}
            unit="cycles"
            icon="⚡"
            status="success"
            trend="up"
            color="green"
            loading={loading}
          />
        </div>

        <div className="dashboard-footer">
          <p>📡 Real-time monitoring • Auto-refresh every 1 minute</p>
          <p>Last refreshed: {lastSyncLabel}</p>
        </div>
      </main>
    </div>
  );
}

function formatDateTime(value) {
  if (!value) return 'Never';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invalid date';

  return `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`;
}

function getVoltageStatus(voltage) {
  if (voltage === null || voltage === undefined) return 'unknown';
  if (voltage >= 11.8) return 'success';
  if (voltage >= 11.0) return 'warning';
  return 'error';
}

function getWastageStatus(wastage) {
  if (wastage === null || wastage === undefined) return 'unknown';
  if (wastage < 10) return 'success';
  if (wastage < 25) return 'warning';
  return 'error';
}
