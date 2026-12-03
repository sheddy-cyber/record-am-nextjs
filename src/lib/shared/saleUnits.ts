// Copied from the Record Am phone app (lib/saleUnits.ts) so both apps save and read
// records identically. Keep the two in step when either changes.

// ============================================================
// RECORD AM - sale units (a carton can be sold whole or by the piece)
// No runtime imports, so Node tests and the voice interpreter can use it.
// ============================================================

type UnitProduct = { unit: string };

export type SaleUnitOption = {
  label: string;
  value: string;
  stockFactor: number;
};

const BUNDLED_UNIT_CONFIG: Record<string, { label: string; childLabel: string; childValue: string; bundleSize?: number }> = {
  dozen: { label: 'Dozen', childLabel: 'Piece', childValue: 'piece', bundleSize: 12 },
  kg: { label: 'Kilogram', childLabel: 'Gram', childValue: 'g', bundleSize: 1000 },
  litre: { label: 'Litre', childLabel: 'Millilitre', childValue: 'ml', bundleSize: 1000 },
  pack: { label: 'Pack', childLabel: 'Unit', childValue: 'piece' },
  carton: { label: 'Carton', childLabel: 'Unit', childValue: 'piece' },
  bag: { label: 'Bag', childLabel: 'Unit', childValue: 'piece' },
};

export function getDefaultBundleSize(product: UnitProduct) {
  return BUNDLED_UNIT_CONFIG[product.unit]?.bundleSize;
}

export function usesCustomBundleSize(product: UnitProduct) {
  return Boolean(BUNDLED_UNIT_CONFIG[product.unit] && !BUNDLED_UNIT_CONFIG[product.unit].bundleSize);
}

export function getSaleUnitOptions(product: UnitProduct, bundleSize?: number) {
  const unitConfig = BUNDLED_UNIT_CONFIG[product.unit];
  const baseOption: SaleUnitOption = {
    label: unitConfig?.label ?? product.unit.charAt(0).toUpperCase() + product.unit.slice(1),
    value: product.unit,
    stockFactor: 1,
  };

  if (!unitConfig) {
    return [baseOption];
  }

  const resolvedBundleSize = unitConfig.bundleSize ?? Math.max(bundleSize ?? 1, 1);

  return [
    baseOption,
    {
      label: unitConfig.childLabel,
      value: unitConfig.childValue,
      stockFactor: 1 / resolvedBundleSize,
    },
  ];
}

export function getSaleUnitOption(product: UnitProduct, unit: string, bundleSize?: number) {
  const options = getSaleUnitOptions(product, bundleSize);
  return options.find((option) => option.value === unit) ?? options[0];
}
