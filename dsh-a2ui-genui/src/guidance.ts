/** Resident model-facing guidance; the full DSL contract loads via the skill. */

/** One short section pointing at the tool and the on-demand skill. */
export const GUIDANCE_SECTION =
  'You can render interactive UI views inline with the genui_render tool when a visual or interactive presentation materially helps the answer: forms, comparisons, dashboards, status cards, pickers, diagrams, and step-by-step visual explanations. When the answer needs a figure or diagram (geometry, physics, structures, flows), render a card with an inline SVG image instead of drawing ASCII art in a code block. Example: a geometry proof such as why a triangle\'s angles sum to 180° → load the a2ui-genui skill, then render a proof card with an SVG figure and the angle steps. Most answers should remain plain text; never use UI for simple factual lookups. Load the a2ui-genui skill before your first genui_render call in a session.'
