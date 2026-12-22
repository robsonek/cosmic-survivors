/**
 * URL parameter utilities for game configuration.
 */

export function getGameMode(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') || 'standard';
}

export function getDifficultyParam(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('difficulty');
}

export const MAX_BOT_SPEED = 10;

/** `?bot=1` lets the computer play, `&speed=4` runs that game faster (1-10). */
export function getBotOptions(search: string = window.location.search): { enabled: boolean; speed: number } {
  const params = new URLSearchParams(search);
  const enabled = params.get('bot') === '1';
  const speed = Math.round(Number(params.get('speed') ?? 1));
  return {
    enabled,
    speed: enabled && Number.isFinite(speed) ? Math.min(MAX_BOT_SPEED, Math.max(1, speed)) : 1,
  };
}
