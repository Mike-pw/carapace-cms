// Free protects, Pro adds flexibility. Every place that would differ by plan
// asks here, so charging later changes this one function and not the design.
// Until Pro is built (step G5) every installation is on `free`, and nothing reads `pro`.

export type Plan = 'free' | 'pro';

export function planFor(_installationId: number): Plan {
  return 'free';
}
