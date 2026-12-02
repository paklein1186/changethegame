import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { foldSearch } from "@/lib/searchText";

export interface SearchableOption { value: string; label: string; count?: number }

// Recherche dans les libellés sans casse ni accents (« ecologique » trouve « écologique »).
const filterByLabel = (_value: string, search: string, keywords?: string[]) =>
  foldSearch((keywords ?? []).join(" ")).includes(foldSearch(search)) ? 1 : 0;

/**
 * Liste déroulante avec champ de recherche, pour les listes longues (besoins, territoires, guildes).
 * `allLabel` : option « tout » placée en tête, toujours visible ; sans elle, `placeholder` s'affiche tant que
 * rien n'est choisi.
 */
export function SearchableSelect({ value, onChange, options, allValue = "all", allLabel, placeholder, searchPlaceholder, emptyText, className }: {
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  allValue?: string;
  allLabel?: string;
  placeholder?: string;
  searchPlaceholder: string;
  emptyText: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const pick = (v: string) => { onChange(v); setOpen(false); };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className={cn("h-8 justify-between gap-1 px-3 text-xs font-normal", className)}>
          <span className={cn("truncate", !selected && !allLabel && "text-muted-foreground")}>{selected ? selected.label : allLabel ?? placeholder}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(22rem,calc(100vw-2rem))] p-0" align="start">
        <Command filter={filterByLabel}>
          <CommandInput placeholder={searchPlaceholder} className="text-xs" />
          <CommandList className="max-h-72">
            <CommandEmpty className="py-4 text-center text-xs text-muted-foreground">{emptyText}</CommandEmpty>
            <CommandGroup>
              {allLabel && (
                <CommandItem value={allValue} keywords={[allLabel]} onSelect={() => pick(allValue)} className="text-xs" forceMount>
                  <Check className={cn("mr-2 h-3.5 w-3.5", value === allValue ? "opacity-100" : "opacity-0")} />
                  {allLabel}
                </CommandItem>
              )}
              {options.map((o) => (
                <CommandItem key={o.value} value={o.value} keywords={[o.label]} onSelect={() => pick(o.value)} className="text-xs">
                  <Check className={cn("mr-2 h-3.5 w-3.5 shrink-0", value === o.value ? "opacity-100" : "opacity-0")} />
                  <span className="flex-1">{o.label}</span>
                  {o.count !== undefined && <span className="ml-2 tabular-nums text-muted-foreground">{o.count}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
