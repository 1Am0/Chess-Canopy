"use client";
import * as React from "react";
import { ContextMenu as ContextMenuPrimitive } from "radix-ui";
import { InkTick } from "@/components/field/InkTick";
import { cn } from "@/lib/utils";
import { keepNavKeysLocal } from "@/components/ui/keys";

/* Right-click menus, drawn like the dropdown menus (components/ui/dropdown-menu.tsx): an index card with printed rows. */
const ContextMenu = ContextMenuPrimitive.Root;
const ContextMenuTrigger = ContextMenuPrimitive.Trigger;
const ContextMenuSub = ContextMenuPrimitive.Sub;

const ROW =
  "paper-row relative flex min-h-8 cursor-default items-center gap-2 rounded-none px-2 py-1 text-sm outline-hidden select-none focus:text-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";
const CARD = "paper-card relative z-50 min-w-[8rem] p-1 text-popover-foreground data-[state=open]:paper-settle";

function ContextMenuContent({ className, children, onKeyDown, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Content>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content
        data-local-keys
        onKeyDown={(e) => {
          onKeyDown?.(e);
          keepNavKeysLocal(e);
        }}
        className={cn(CARD, className)}
        {...props}
      >
        {children}
      </ContextMenuPrimitive.Content>
    </ContextMenuPrimitive.Portal>
  );
}

function ContextMenuSubContent({ className, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.SubContent>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.SubContent data-local-keys className={cn(CARD, className)} {...props} />
    </ContextMenuPrimitive.Portal>
  );
}

function ContextMenuSubTrigger({ className, children, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.SubTrigger>) {
  return (
    <ContextMenuPrimitive.SubTrigger className={cn(ROW, className)} {...props}>
      {children}
      <span aria-hidden className="ml-auto pl-3 text-muted-foreground">›</span>
    </ContextMenuPrimitive.SubTrigger>
  );
}

function ContextMenuItem({ className, variant = "default", ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Item> & { variant?: "default" | "destructive" }) {
  return (
    <ContextMenuPrimitive.Item
      data-variant={variant}
      className={cn(ROW, "data-[variant=destructive]:text-loss-text data-[variant=destructive]:[--hilite:var(--hilite-pink)]", className)}
      {...props}
    />
  );
}

function ContextMenuCheckboxItem({ className, children, checked, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.CheckboxItem>) {
  const seed = React.useId();
  return (
    <ContextMenuPrimitive.CheckboxItem checked={checked} className={cn(ROW, "pr-2 pl-8", className)} {...props}>
      <span className="pointer-events-none absolute left-2 flex size-3.5 items-center justify-center">
        <ContextMenuPrimitive.ItemIndicator>
          <InkTick seed={seed} draw className="size-4 text-ink" />
        </ContextMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </ContextMenuPrimitive.CheckboxItem>
  );
}

function ContextMenuSeparator({ className, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return <ContextMenuPrimitive.Separator className={cn("pencil-rule -mx-1 my-0.5", className)} {...props} />;
}

function ContextMenuLabel({ className, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Label>) {
  return <ContextMenuPrimitive.Label className={cn("kicker mb-0 px-2 pt-2 pb-1", className)} {...props} />;
}

export {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuSeparator,
  ContextMenuLabel,
  ContextMenuSub,
  ContextMenuSubTrigger,
  ContextMenuSubContent,
};
