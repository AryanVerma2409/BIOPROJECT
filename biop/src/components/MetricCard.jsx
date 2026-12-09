import '../styles/MetricCard.css';

export default function MetricCard({ title, value, unit, icon, status, trend, color, loading }) {
  return (
    <div className={`metric-card ${color} ${status} ${loading ? 'loading' : ''}`}>
      <div className="card-decoration"></div>
      <div className="status-indicator" style={{ backgroundColor: getStatusColor(status) }}></div>

      <div className="card-header">
        <div className="card-icon">{icon}</div>
        <h3 className="card-title">{title}</h3>
      </div>

      <div className="card-divider"></div>

      <div className="card-content">
        {loading ? (
          <div className="skeleton-loader">
            <div className="skeleton-value"></div>
            <div className="skeleton-unit"></div>
          </div>
        ) : (
          <>
            <div className="value-container">
              <span className="main-value">{value}</span>
              {unit && <span className="unit">{unit}</span>}
            </div>

            <div className="trend-indicator">
              <span className="trend-icon">{getTrendIcon(trend)}</span>
              <span className="trend-text">{getStatusLabel(status)}</span>
            </div>
          </>
        )}
      </div>

      <div className="card-shine"></div>
    </div>
  );
}

function getStatusColor(status) {
  switch (status) {
    case 'success':
      return '#10b981';
    case 'warning':
      return '#f59e0b';
    case 'error':
      return '#ef4444';
    default:
      return '#6b7280';
  }
}

function getTrendIcon(trend) {
  switch (trend) {
    case 'up':
      return '↑';
    case 'down':
      return '↓';
    default:
      return '→';
  }
}

function getStatusLabel(status) {
  switch (status) {
    case 'success':
      return 'Normal';
    case 'warning':
      return 'Caution';
    case 'error':
      return 'Critical';
    default:
      return 'Unknown';
  }
}
