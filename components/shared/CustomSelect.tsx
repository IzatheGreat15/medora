"use client";

import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Check, ChevronDown } from "lucide-react";

type OptionProps = {
  value?: string | number;
  disabled?: boolean;
  children?: ReactNode;
};

type CustomSelectProps = {
  id?: string;
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  name?: string;
  form?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  className?: string;
  containerClassName?: string;
  style?: CSSProperties;
  children: ReactNode;
};

function getTextContent(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }

  if (Array.isArray(node)) {
    return node.map(getTextContent).join("");
  }

  if (isValidElement<{ children?: ReactNode }>(node)) {
    return getTextContent(node.props.children);
  }

  return "";
}

export default function CustomSelect({
  id,
  value,
  defaultValue,
  onValueChange,
  name,
  form,
  required = false,
  disabled = false,
  placeholder,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  children,
  className = "",
  containerClassName = "",
  style,
}: CustomSelectProps) {
  const generatedId = useId();
  const controlId = id ?? `custom-select-${generatedId}`;
  const listboxId = `${controlId}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);
  const autoSelectedValueRef = useRef<string | null>(null);
  const typeaheadRef = useRef("");
  const typeaheadTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [isOpen, setIsOpen] = useState(false);
  const [isInvalid, setIsInvalid] = useState(false);
  const options = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<OptionProps>(child) || child.type !== "option") {
      return [];
    }

    const label = child.props.children;

    return [
      {
        value:
          child.props.value === undefined
            ? getTextContent(label)
            : String(child.props.value),
        label,
        disabled: Boolean(child.props.disabled),
      },
    ];
  });

  const enabledIndexes = options.reduce<number[]>((indexes, option, index) => {
    if (!option.disabled) indexes.push(index);
    return indexes;
  }, []);
  const selectableOptions = options.filter(
    (option) => !option.disabled && option.value !== "",
  );
  const autoSelectValue =
    selectableOptions.length === 1 ? selectableOptions[0].value : undefined;
  const initialValue =
    defaultValue === undefined
      ? options[0]?.value ?? ""
      : String(defaultValue);
  const [uncontrolledValue, setUncontrolledValue] = useState(initialValue);
  const selectedValue =
    value === undefined ? uncontrolledValue : String(value);
  const selectedIndex = options.findIndex(
    (option) => option.value === selectedValue,
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  useEffect(() => {
    if (disabled || autoSelectValue === undefined) {
      autoSelectedValueRef.current = null;
      return;
    }

    if (
      selectedValue === autoSelectValue ||
      (selectedValue !== "" && selectedIndex >= 0)
    ) {
      autoSelectedValueRef.current = null;
      return;
    }

    if (autoSelectedValueRef.current === autoSelectValue) return;

    autoSelectedValueRef.current = autoSelectValue;
    setUncontrolledValue(autoSelectValue);
    onValueChange?.(autoSelectValue);
    setIsInvalid(false);
  }, [
    autoSelectValue,
    disabled,
    onValueChange,
    selectedIndex,
    selectedValue,
  ]);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;

    listboxRef.current
      ?.querySelector(`[data-option-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, isOpen]);

  useEffect(
    () => () => {
      if (typeaheadTimeoutRef.current) {
        clearTimeout(typeaheadTimeoutRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!required) return;

    const formElement = rootRef.current?.closest("form");
    if (!formElement) return;

    function validateRequiredSelection(event: Event) {
      if (disabled || selectedValue !== "") return;

      event.preventDefault();
      event.stopImmediatePropagation();
      setIsInvalid(true);
      setIsOpen(false);
      triggerRef.current?.focus();
    }

    formElement.addEventListener("submit", validateRequiredSelection, true);
    return () =>
      formElement.removeEventListener(
        "submit",
        validateRequiredSelection,
        true,
      );
  }, [disabled, required, selectedValue]);

  function getFirstEnabledIndex() {
    return enabledIndexes[0] ?? -1;
  }

  function openMenu() {
    setActiveIndex(
      selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : getFirstEnabledIndex(),
    );
    setIsOpen(true);
  }

  function moveActiveIndex(direction: 1 | -1) {
    if (enabledIndexes.length === 0) return;

    const currentPosition = enabledIndexes.indexOf(activeIndex);
    const nextPosition =
      currentPosition < 0
        ? direction === 1
          ? 0
          : enabledIndexes.length - 1
        : (currentPosition + direction + enabledIndexes.length) %
          enabledIndexes.length;

    setActiveIndex(enabledIndexes[nextPosition]);
  }

  function selectOption(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;

    setUncontrolledValue(option.value);
    onValueChange?.(option.value);
    setIsInvalid(false);
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Tab" && isOpen) {
      setIsOpen(false);
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        openMenu();
      } else {
        moveActiveIndex(event.key === "ArrowDown" ? 1 : -1);
      }
      return;
    }

    if (
      event.key.length === 1 &&
      event.key !== " " &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const query = `${typeaheadRef.current}${event.key}`.toLowerCase();
      typeaheadRef.current = query;

      if (typeaheadTimeoutRef.current) {
        clearTimeout(typeaheadTimeoutRef.current);
      }
      typeaheadTimeoutRef.current = setTimeout(() => {
        typeaheadRef.current = "";
      }, 700);

      const matchingIndex = enabledIndexes.find((index) =>
        getTextContent(options[index].label).toLowerCase().startsWith(query),
      );
      if (matchingIndex !== undefined) {
        setActiveIndex(matchingIndex);
        setIsOpen(true);
      }
      return;
    }

    if (event.key === "Home" || event.key === "End") {
      if (!isOpen) return;
      event.preventDefault();
      setActiveIndex(
        event.key === "Home"
          ? getFirstEnabledIndex()
          : enabledIndexes[enabledIndexes.length - 1] ?? -1,
      );
      return;
    }

    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      setIsOpen(false);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (isOpen) {
        selectOption(activeIndex);
      } else {
        openMenu();
      }
    }
  }

  return (
    <div ref={rootRef} className={`relative ${containerClassName}`}>
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={
          isOpen && activeIndex >= 0
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-required={required || undefined}
        aria-invalid={isInvalid || undefined}
        disabled={disabled}
        onClick={() => (isOpen ? setIsOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={`relative inline-flex items-center justify-between text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B55]/20 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        style={{ ...style, paddingRight: "2.5rem" }}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            selectedValue === "" ? "text-slate-400" : ""
          }`}
        >
          {selectedOption?.label ?? placeholder ?? ""}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {name && (
        <input
          type="hidden"
          name={name}
          form={form}
          value={selectedValue}
          disabled={disabled}
        />
      )}

      <ul
        ref={listboxRef}
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        hidden={!isOpen}
        className="absolute left-0 z-50 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
      >
        {options.map((option, index) => (
          <li
            key={`${option.value}-${index}`}
            id={`${listboxId}-option-${index}`}
            role="option"
            aria-selected={index === selectedIndex}
            aria-disabled={option.disabled || undefined}
            data-option-index={index}
            onMouseEnter={() => {
              if (!option.disabled) setActiveIndex(index);
            }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              // Prevent an enclosing <label> from re-activating the combobox trigger after option selection.
              event.preventDefault();
              event.stopPropagation();
              selectOption(index);
            }}
            className={`flex min-h-10 items-center justify-between gap-3 px-3 py-2 text-sm ${
              option.disabled
                ? "cursor-not-allowed text-slate-300"
                : index === activeIndex
                  ? "cursor-pointer bg-[#F0F7F2] text-[#173F35]"
                  : "cursor-pointer text-slate-700 hover:bg-slate-50"
            } ${index === selectedIndex ? "font-medium" : ""}`}
          >
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {index === selectedIndex && (
              <Check
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-[#176B55]"
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
