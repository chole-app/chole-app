import { cn } from "@/lib/utils";

/** Numbers and scores stay left-to-right inside Hebrew text. */
export function Num({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {children}
    </span>
  );
}

export function Delta({ value, className }: { value: number | null; className?: string }) {
  if (value === null) return null;
  const r = Math.round(value);
  if (r === 0) return <Num className={cn("text-muted-foreground", className)}>±0</Num>;
  return (
    <Num className={cn(r > 0 ? "text-win" : "text-loss", className)}>
      {r > 0 ? `+${r}` : `−${Math.abs(r)}`}
    </Num>
  );
}
