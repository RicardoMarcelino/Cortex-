"use client";

import { useEffect } from "react";
import { installActivityTracker } from "@/lib/cortex-activity";
import { Starfield } from "./starfield";
import { GalaxyBurst } from "./galaxy-burst";

export function FxRoot() {
  useEffect(() => { installActivityTracker(); }, []);
  return <><Starfield /><GalaxyBurst /></>;
}
