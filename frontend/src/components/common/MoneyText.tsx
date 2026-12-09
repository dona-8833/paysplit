type MoneyTextProps = {
  amount: number;
  currency: string;
};

export function MoneyText({ amount, currency }: MoneyTextProps) {
  return <span>{new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount)}</span>;
}
