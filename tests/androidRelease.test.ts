import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/services/nativeBridge', () => ({
  isNativeMobilePlatform: () => true,
  openExternalUrl: vi.fn()
}));

describe('Android release independence', () => {
  it('does not contact the web release feed on native launch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { checkGitHubUpdate } = await import('../src/services/githubUpdateService');
    const result = await checkGitHubUpdate();
    expect(result.status).toBe('up_to_date');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
