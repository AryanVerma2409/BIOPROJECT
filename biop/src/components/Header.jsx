import { useState } from 'react';
import '../styles/Header.css';

export default function Header({
  lastUpdated = 'Never',
  deviceId = 'Unavailable',
  signalStrength = 0,
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState('Bio Project');
  const parsedSignalStrength = Number(signalStrength);
  const safeSignalStrength = Number.isFinite(parsedSignalStrength)
    ? Math.min(100, Math.max(0, parsedSignalStrength))
    : 0;

  const handleProjectSelect = (project) => {
    setSelectedProject(project);
    setDropdownOpen(false);
  };

  return (
    <header className="header">
      <div className="header-container">
        <div className="header-left">
          <div className="logo-section">
            <div className="logo-icon">🧬</div>
            <h1>BioProject Dashboard</h1>
          </div>
        </div>

        <div className="header-center">
          <div className="info-item">
            <span className="info-label">Last Updated</span>
            <span className="info-value">{lastUpdated}</span>
          </div>

          <div className="divider"></div>

          <div className="info-item">
            <span className="info-label">Device ID</span>
            <span className="info-value">{deviceId}</span>
          </div>

          <div className="divider"></div>

          <div className="info-item signal-item">
            <span className="signal-icon">{getSignalIcon(safeSignalStrength)}</span>
            <div className="signal-info">
              <span className="info-label">Signal Strength</span>
              <div className="signal-display">
                <span className="signal-value">{safeSignalStrength}%</span>
                <span className="signal-label">{getSignalLabel(safeSignalStrength)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="header-right">
          <div className="dropdown-container">
            <button
              type="button"
              className="dropdown-button"
              onClick={() => setDropdownOpen((current) => !current)}
            >
              <span>{selectedProject}</span>
              <span className={`dropdown-icon ${dropdownOpen ? 'open' : ''}`}>▼</span>
            </button>

            {dropdownOpen && (
              <div className="dropdown-menu">
                <button
                  type="button"
                  className={`dropdown-item ${selectedProject === 'Bio Project' ? 'active' : ''}`}
                  onClick={() => handleProjectSelect('Bio Project')}
                >
                  <span className="checkmark">✓</span>
                  Bio Project
                </button>
                <button
                  type="button"
                  className={`dropdown-item ${selectedProject === 'Select' ? 'active' : ''}`}
                  onClick={() => handleProjectSelect('Select')}
                >
                  <span className="checkmark">✓</span>
                  Select
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="signal-bar">
        <div
          className="signal-bar-fill"
          style={{
            width: `${safeSignalStrength}%`,
            backgroundColor: safeSignalStrength >= 75 ? '#10b981' : safeSignalStrength >= 40 ? '#f59e0b' : '#ef4444',
          }}
        ></div>
      </div>
    </header>
  );
}

function getSignalIcon(strength) {
  if (strength >= 75) return '📶';
  if (strength >= 40) return '📡';
  return '📉';
}

function getSignalLabel(strength) {
  if (strength >= 75) return 'Strong';
  if (strength >= 40) return 'Medium';
  return 'Weak';
}
