const candidateApiBases = buildApiBaseCandidates();

class DataService {
  async fetchLatestData() {
    let lastError = null;

    for (const apiBaseUrl of candidateApiBases) {
      try {
        const response = await fetchWithTimeout(`${apiBaseUrl}/device/latest?ts=${Date.now()}`, {
          cache: 'no-store',
        });

        if (response.ok) {
          return response.json();
        }

        if (response.status === 404) {
          lastError = new Error(`API route not found at ${apiBaseUrl}`);
          continue;
        }

        throw new Error(`Failed to load device data (${response.status}) from ${apiBaseUrl}`);
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error('Failed to load device data');
  }
}

export default new DataService();

function buildApiBaseCandidates() {
  const candidates = [];
  const explicitApiUrl = import.meta.env.VITE_API_URL || import.meta.env.REACT_APP_API_URL;

  if (explicitApiUrl) {
    candidates.push(trimTrailingSlash(explicitApiUrl));
  }

  if (typeof window !== 'undefined') {
    candidates.push(`${window.location.origin}/api`);
  }

  candidates.push('http://localhost:8080/api');

  return [...new Set(candidates.map(trimTrailingSlash))];
}

function trimTrailingSlash(value) {
  return value.replace(/\/+$/, '');
}

async function fetchWithTimeout(url, options, timeoutMs = 4000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
