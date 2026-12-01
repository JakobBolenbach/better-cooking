export interface SeenError {
  text: string;
  where: string;
  stack?: string;
}
export function isPluginError(e: SeenError): boolean;
export function isIgnoredError(e: SeenError): boolean;
