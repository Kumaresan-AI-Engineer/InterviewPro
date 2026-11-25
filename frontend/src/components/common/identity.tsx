import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";

/** Company mark: initials on a soft brand-coloured gradient tile. */
export function CompanyLogo({ name, color = "#4f46e5", size = 44, className }: { name: string; color?: string | null; size?: number; className?: string }) {
  const c = color || "#4f46e5";
  return (
    <div
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-xl font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_1px_2px_rgba(15,23,42,.15)]", className)}
      style={{ width: size, height: size, fontSize: size * 0.36, background: `linear-gradient(135deg, ${c}, color-mix(in oklch, ${c} 62%, #0f172a))` }}
    >
      {initials(name)}
    </div>
  );
}

/** Person avatar with deterministic colour from the profile. */
export function DevAvatar({ name, color = "#6366f1", size = 36, className, ring }: { name: string; color?: string | null; size?: number; className?: string; ring?: boolean }) {
  const c = color || "#6366f1";
  return (
    <div
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-full font-semibold text-white", ring && "ring-2 ring-background", className)}
      style={{ width: size, height: size, fontSize: size * 0.37, background: `linear-gradient(145deg, ${c}, color-mix(in oklch, ${c} 70%, #1e1b4b))` }}
    >
      {initials(name)}
    </div>
  );
}

export function AvatarStack({ people, max = 4, size = 26 }: { people: { name: string; color?: string | null }[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  return (
    <div className="flex items-center">
      {shown.map((p, i) => (
        <DevAvatar key={p.name + i} name={p.name} color={p.color} size={size} ring className={i ? "-ml-2" : ""} />
      ))}
      {people.length > max && (
        <span className="-ml-2 grid place-items-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground ring-2 ring-background" style={{ width: size, height: size }}>
          +{people.length - max}
        </span>
      )}
    </div>
  );
}
