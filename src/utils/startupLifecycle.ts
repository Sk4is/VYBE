export type StartupPhase =
  | 'initializing'
  | 'restoring_session'
  | 'syncing_library'
  | 'preparing_experience'
  | 'ready'
  | 'error';

export type AuthCheckClassification =
  | 'authenticated'
  | 'unauthenticated'
  | 'transient-error';

export type StartupTranslationKey =
  | 'auth.initializingVybe'
  | 'auth.restoringSession'
  | 'auth.syncingLibrary'
  | 'auth.preparingExperience'
  | 'auth.startupErrorTitle';

export function getStartupPhaseTranslationKey(
  phase: StartupPhase
): StartupTranslationKey {
  switch (phase) {
    case 'initializing':
      return 'auth.initializingVybe';
    case 'restoring_session':
      return 'auth.restoringSession';
    case 'syncing_library':
      return 'auth.syncingLibrary';
    case 'preparing_experience':
      return 'auth.preparingExperience';
    case 'error':
      return 'auth.startupErrorTitle';
    case 'ready':
    default:
      return 'auth.restoringSession';
  }
}

export function classifyAuthSessionResponse(params: {
  ok: boolean;
  status: number;
  authenticated?: boolean;
  hasUser?: boolean;
}): AuthCheckClassification {
  if (params.status === 401 || params.status === 403) {
    return 'unauthenticated';
  }
  if (!params.ok) {
    return 'transient-error';
  }
  if (params.authenticated && params.hasUser) {
    return 'authenticated';
  }
  if (params.authenticated === false) {
    return 'unauthenticated';
  }
  return 'transient-error';
}
