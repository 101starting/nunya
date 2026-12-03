const LINES = [
  "Keys that outlast the future.",
  "Public chain. Private business.",
  "One key. One signature. Then gone.",
  "Transparency is great. Until it's your money.",
  "Less explaining.",
  "Not everything needs an audience.",
  "Your wallet. Your business.",
  "Built for the day keys break.",
];

/** A quiet ticker between the hero and the app. Pure CSS; pauses under reduced motion. */
export function Marquee() {
  const row = (
    <div className="flex shrink-0 items-center">
      {LINES.map((l) => (
        <span key={l} className="flex items-center whitespace-nowrap px-8 text-[15px] text-smoke">
          {l}
          <span className="ml-16 inline-block h-1.5 w-1.5 rounded-full bg-lime/70" aria-hidden />
        </span>
      ))}
    </div>
  );
  return (
    <div className="relative overflow-hidden border-y border-line py-5 [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]" aria-hidden>
      <div className="flex w-max animate-marquee">
        {row}
        {row}
      </div>
    </div>
  );
}
