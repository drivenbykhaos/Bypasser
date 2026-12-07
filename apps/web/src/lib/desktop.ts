/** Bridge exposed by the Electron preload script. Absent in a normal browser. */
export interface DesktopBridge {
  platform: string;
  captureScreen(): Promise<string>;
  setAlwaysOnTop(on: boolean): Promise<void>;
  setOpacity(value: number): Promise<void>;
  setCompact(on: boolean): Promise<void>;
  toggleOverlay(): Promise<void>;
  minimize(): Promise<void>;
  hideOverlay(): Promise<void>;
  openMain(): Promise<void>;
  updateShortcuts(map: Record<string, string>): Promise<{ failed: string[] }>;
  onCaptureRequested(cb: () => void): () => void;
  onCaptureState(cb: (active: boolean) => void): () => void;
}
declare global { interface Window { sentrixDesktop?: DesktopBridge } }
export const desktop = (): DesktopBridge | undefined => window.sentrixDesktop;
export const isDesktop = () => !!window.sentrixDesktop;
