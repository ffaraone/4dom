/** Pick a country by typing its name in the UI language (F8.21); empty means none. */
import { ChevronDown, X } from "lucide-react";
import { useMemo } from "react";
import {
  Button as AriaButton,
  ComboBox,
  Group,
  Input,
  ListBox,
  ListBoxItem,
  Popover,
  useFilter,
} from "react-aria-components";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/base/input/label";
import { cx } from "@/utils/cx";
import { countries } from "../i18n/countries";
import { Flag } from "./CountryFlag";

export function CountrySelect({
  value,
  onChange,
  label,
  placeholder,
  className,
}: {
  value: string | null;
  onChange: (code: string | null) => void;
  /** visible label; without it, `placeholder` names the field for screen readers */
  label?: string;
  placeholder?: string;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const items = useMemo(() => countries(i18n.language), [i18n.language]);
  // accents and case do not matter: "espana" finds "España"
  const { contains } = useFilter({ sensitivity: "base" });

  return (
    <ComboBox
      className={cx("flex flex-col gap-1.5", className)}
      aria-label={label ? undefined : placeholder}
      defaultItems={items}
      selectedKey={value}
      onSelectionChange={(key) => onChange(key === null ? null : String(key))}
      defaultFilter={contains}
      menuTrigger="focus"
    >
      {label && <Label>{label}</Label>}
      <Group className="relative flex w-full items-center rounded-lg bg-primary shadow-xs ring-1 ring-primary ring-inset focus-within:ring-2 focus-within:ring-brand">
        {value && <Flag code={value} className="absolute left-3" />}
        <Input
          placeholder={placeholder}
          className={cx(
            "w-full bg-transparent py-2 pr-16 text-md text-primary outline-hidden placeholder:text-placeholder",
            value ? "pl-10" : "pl-3",
          )}
        />
        {value && (
          <AriaButton
            aria-label={t("country.clear")}
            className="absolute right-9 rounded p-1 text-fg-quaternary outline-focus-ring hover:text-fg-quaternary_hover focus-visible:outline-2"
            onPress={() => onChange(null)}
          >
            <X className="size-4" aria-hidden />
          </AriaButton>
        )}
        <AriaButton className="absolute right-2 rounded p-1 text-fg-quaternary outline-focus-ring focus-visible:outline-2">
          <ChevronDown className="size-4" aria-hidden />
        </AriaButton>
      </Group>
      <Popover className="max-h-72 w-(--trigger-width) overflow-auto rounded-lg bg-primary py-1 shadow-lg ring-1 ring-secondary_alt">
        <ListBox className="outline-hidden">
          {(item: { code: string; name: string }) => (
            <ListBoxItem
              id={item.code}
              textValue={item.name}
              className={({ isFocused, isSelected }) =>
                cx(
                  "mx-1.5 flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-primary outline-hidden",
                  isFocused && "bg-primary_hover",
                  isSelected && "font-semibold",
                )
              }
            >
              <Flag code={item.code} />
              {item.name}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </ComboBox>
  );
}
