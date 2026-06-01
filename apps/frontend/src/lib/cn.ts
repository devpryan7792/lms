/**
 * `cn` — class-name helper, used everywhere in the design system.
 * Merges clsx output through tailwind-merge so later utility classes
 * win over earlier ones (e.g. `cn('p-2', condition && 'p-4')`).
 */
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
