"use client";

import { forwardRef, useRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { motion, useMotionValue, useSpring, useReducedMotion } from "motion/react";

type Variant = "primary" | "ghost" | "outline" | "quiet";
type Size = "sm" | "md" | "lg";

const base =
  "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium tracking-[-0.01em] transition-[background,color,border-color,box-shadow,opacity] duration-300 ease-[cubic-bezier(.16,1,.3,1)] disabled:cursor-not-allowed disabled:opacity-40";

const variants: Record<Variant, string> = {
  primary:
    "bg-lime text-ink hover:bg-[#d4ff6e] shadow-[0_0_0_1px_rgba(198,255,74,.4),0_10px_40px_-10px_rgba(198,255,74,.55)] hover:shadow-[0_0_0_1px_rgba(198,255,74,.6),0_14px_60px_-10px_rgba(198,255,74,.75)]",
  outline: "border border-line-strong text-bone hover:border-bone/40 hover:bg-white/[0.04]",
  ghost: "text-fog hover:text-bone hover:bg-white/[0.04]",
  quiet: "bg-white/[0.05] text-bone hover:bg-white/[0.09] border border-line",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-4 text-[13px]",
  md: "h-11 px-5 text-sm",
  lg: "h-14 px-7 text-[15px]",
};

export interface ButtonProps
  extends Omit<ComponentPropsWithoutRef<"button">, "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"> {
  variant?: Variant;
  size?: Size;
  magnetic?: boolean;
  children: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", magnetic = false, className = "", children, ...rest },
  ref,
) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 300, damping: 20 });
  const sy = useSpring(y, { stiffness: 300, damping: 20 });
  const local = useRef<HTMLButtonElement | null>(null);

  return (
    <motion.button
      ref={(el) => {
        local.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      style={magnetic && !reduce ? { x: sx, y: sy } : undefined}
      onPointerMove={(e) => {
        if (!magnetic || reduce || !local.current || e.pointerType !== "mouse") return;
        const r = local.current.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * 0.18);
        y.set((e.clientY - (r.top + r.height / 2)) * 0.28);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
      whileTap={rest.disabled ? undefined : { scale: 0.97 }}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
});

export function LinkButton({
  href,
  variant = "primary",
  size = "md",
  className = "",
  children,
  external,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
  external?: boolean;
}) {
  return (
    <motion.a
      href={href}
      whileTap={{ scale: 0.97 }}
      {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </motion.a>
  );
}
