import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const PROTECTED_SELECTOR = "img, picture, svg, [data-image-protected]";
const UI_SELECTOR = "a, button, input, textarea, select, option, label, span, [contenteditable='true'], h1, h2, h3, h4, h5, h6, p";
const TEXT_ANCESTOR_SELECTOR = "input, textarea, select, option, [contenteditable='true'], h1, h2, h3, h4, h5, h6, p, span";

function hasImageBackground(element: Element): boolean {
  const background = getComputedStyle(element).backgroundImage;
  return background !== "none" && background.includes("url(");
}

function isProtectedTarget(element: Element): boolean {
  if (element.closest(PROTECTED_SELECTOR)) return true;
  if (hasImageBackground(element)) return true;
  if (element.matches(UI_SELECTOR) || element.closest(TEXT_ANCESTOR_SELECTOR)) return false;
  for (let current: Element | null = element; current; current = current.parentElement) {
    if (hasImageBackground(current)) return true;
  }
  return false;
}

function blockContextMenu(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (isProtectedTarget(target)) {
    event.preventDefault();
    return;
  }
  if (!event.clientX && !event.clientY) return;
  // Gradient scrims and badges sit above posters/backdrops without being image elements themselves.
  for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
    if (element.closest(PROTECTED_SELECTOR) || hasImageBackground(element)) {
      event.preventDefault();
      return;
    }
    if (element.matches(UI_SELECTOR)) return;
  }
}

function blockDragStart(event: DragEvent): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.closest(PROTECTED_SELECTOR) || hasImageBackground(target) || target.querySelector(PROTECTED_SELECTOR)) {
    event.preventDefault();
  }
}

export default function ImageProtection() {
  const { pathname } = useLocation();
  const isAdmin = pathname.replace(/\/+$/, "") === "/kelola";

  useEffect(() => {
    const root = document.documentElement;
    if (isAdmin) {
      root.setAttribute("data-image-protection", "off");
      return () => root.removeAttribute("data-image-protection");
    }

    root.setAttribute("data-image-protection", "on");
    document.addEventListener("contextmenu", blockContextMenu, true);
    document.addEventListener("dragstart", blockDragStart, true);
    return () => {
      document.removeEventListener("contextmenu", blockContextMenu, true);
      document.removeEventListener("dragstart", blockDragStart, true);
      root.removeAttribute("data-image-protection");
    };
  }, [isAdmin]);

  return null;
}
