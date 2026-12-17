import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";

export const TooltipProvider = ({ children }: { children: React.ReactNode }) => (
  <TooltipPrimitive.Provider delayDuration={250} skipDelayDuration={200}>{children}</TooltipPrimitive.Provider>
);

// A tooltip that opens on hover, on keyboard focus and on tap. Radix closes a tooltip on pointer down,
// so a touch reopens it after the tap and lets it close on the next tap elsewhere.
export function Tip({ content, children, side = "top", className }: { content: React.ReactNode; children: React.ReactElement; side?: "top" | "bottom" | "left" | "right"; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const touch = React.useRef(false);
  const hovered = React.useRef(false);
  const clicked = React.useRef(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  // A re-render can replace the trigger under a resting pointer, and then no pointerleave ever reaches it.
  // While open, any mouse movement outside the trigger and the tooltip closes it.
  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      // After a normal leave, let Radix keep the gap to the tooltip traversable.
      if (e.pointerType !== "mouse") return;
      const at = e.target as Node | null;
      if (at && trigger.current?.contains(at)) return;
      if (at instanceof Element && at.closest("[data-radix-popper-content-wrapper]")) return;
      if (!hovered.current && !(at instanceof Element && at.closest("[data-tip-trigger]"))) return;
      hovered.current = false;
      setOpen(false);
    };
    document.addEventListener("pointermove", away);
    return () => document.removeEventListener("pointermove", away);
  }, [open]);
  if (!content) return children;
  // Focus left on a link or button by a mouse click must not reopen its tooltip after the pointer moves away.
  const change = (next: boolean) => {
    if (next && clicked.current) return;
    setOpen(next);
  };
  return (
    <TooltipPrimitive.Root open={open} onOpenChange={change}>
      <TooltipPrimitive.Trigger
        asChild
        ref={trigger}
        data-tip-trigger=""
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") {
            hovered.current = true;
            clicked.current = Boolean(e.buttons);
            // Moving straight into another row can cross Radix's hover grace area in one event.
            if (!e.buttons && e.relatedTarget instanceof Element && e.relatedTarget.closest("[data-tip-trigger][aria-describedby]")) setOpen(true);
          }
        }}
        onPointerMove={(e) => { if (e.buttons) e.preventDefault(); }}
        onPointerLeave={() => {
          hovered.current = false;
        }}
        onPointerDown={(e) => {
          touch.current = e.pointerType !== "mouse";
          clicked.current = e.pointerType === "mouse";
        }}
        onBlur={() => {
          clicked.current = false;
        }}
        onClick={() => {
          if (touch.current) window.setTimeout(() => setOpen(true), 0);
        }}
      >
        {children}
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={10}
          collisionPadding={12}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={cn("studio-tip", className)}
        >
          <div className="studio-tip-body scroll-thin">{content}</div>
          <TooltipPrimitive.Arrow className="studio-tip-pointer" width={14} height={7} />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
