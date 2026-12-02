import {
  Anchor,
  createTheme,
  defaultVariantColorsResolver,
  parseThemeColor,
  type CSSVariablesResolver,
  type VariantColorsResolver,
} from '@mantine/core';

/**
 * "light" variants (badges, light buttons, alerts) use a mid shade for their
 * text, which is below WCAG AA contrast on the pale background. Use the darkest
 * shade, darkened a little more, in light mode and a light shade in dark mode.
 */
const variantColorResolver: VariantColorsResolver = (input) => {
  const colors = defaultVariantColorsResolver(input);
  if (input.variant !== 'light') return colors;
  const parsed = parseThemeColor({
    color: input.color ?? input.theme.primaryColor,
    theme: input.theme,
  });
  if (!parsed.isThemeColor || parsed.shade !== undefined) return colors;
  return {
    ...colors,
    color: `light-dark(color-mix(in srgb, var(--mantine-color-${parsed.color}-9), black 25%), var(--mantine-color-${parsed.color}-2))`,
  };
};

export const theme = createTheme({
  primaryColor: 'indigo',
  // Darker shades in light mode so coloured text, links and buttons meet WCAG AA contrast (4.5:1).
  primaryShade: { light: 8, dark: 8 },
  defaultRadius: 'md',
  variantColorResolver,
  components: {
    // Links are underlined so they are recognisable without relying on colour.
    Anchor: Anchor.extend({ defaultProps: { underline: 'always' } }),
  },
});

/** Secondary ("dimmed") and error text with WCAG AA contrast in both colour schemes. */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    '--mantine-color-dimmed': 'var(--mantine-color-gray-7)',
    '--mantine-color-error': 'var(--mantine-color-red-9)',
  },
  dark: {
    '--mantine-color-dimmed': 'var(--mantine-color-dark-1)',
    '--mantine-color-error': 'var(--mantine-color-red-4)',
    // Links and other primary-coloured text need a light shade on the dark background.
    '--mantine-color-anchor': 'var(--mantine-color-indigo-3)',
  },
});
