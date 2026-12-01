import { createContext, useContext } from 'react';

/** Preview mode: the form is shown to an admin, nothing is uploaded or saved. */
export const PreviewModeContext = createContext(false);

export function usePreviewMode(): boolean {
  return useContext(PreviewModeContext);
}
