export interface RayTracer { ready: boolean; reflection: any; gi: any; shadow: any; resize(w: number, h: number): void; render(...a: any[]): void }
