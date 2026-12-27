export function isElectronRuntime() {
  return typeof window !== "undefined" && (window as Window).__JIDAI_ELECTRON__ != null;
}

export function isDesktopRuntime() {
  return isElectronRuntime();
}
