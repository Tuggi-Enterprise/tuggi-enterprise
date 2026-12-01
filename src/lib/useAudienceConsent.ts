"use client";

import { useSyncExternalStore } from "react";
import { isGranted, storedConsent } from "@/lib/consent";

const noopSubscribe = () => () => {};
const clientAudience = (): boolean => isGranted(storedConsent(), "audience");
const serverAudience = (): boolean => false;

/**
 * Whether the audience switch of the cookie notice is on, for the trackers
 * that mount on it (BR-USUARIO-033, edge case of the three trackers). False on
 * the server and until hydration; the answer only changes with a reload, which
 * is what the notice does after a changed answer.
 */
export function useAudienceConsent(): boolean {
  return useSyncExternalStore(noopSubscribe, clientAudience, serverAudience);
}
