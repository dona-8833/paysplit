type MaskedFieldProps = {
  label: string;
  value: string;
};

export function MaskedField({ label, value }: MaskedFieldProps) {
  const maskedValue = value.length > 4 ? `${"*".repeat(value.length - 4)}${value.slice(-4)}` : value;

  return (
    <span>
      {label}: {maskedValue}
    </span>
  );
}
