import type { PatternReference } from "../src/lib/types";
export function patternReference(entry: unknown): PatternReference | null;
export function patternReferences(spec: unknown): PatternReference[];
export function isCountReference(id: string): boolean;
