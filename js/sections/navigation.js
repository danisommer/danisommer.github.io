import { getLanguage } from "../core/i18n.js";
import { record } from "../core/visit.js";

const desktopLayout = window.matchMedia("(min-width: 993px)");

export function setup({ changeLanguage }) {
  setupLanguageToggles(changeLanguage);
  setupMobileMenu();
  setupActiveLink();
}

export function render({ profile }) {
  document.querySelector(".brand-full").textContent = profile.name;
  document.querySelector(".brand-short").textContent = profile.shortName;

  for (const button of document.querySelectorAll("[data-lang]")) {
    button.setAttribute("aria-pressed", String(button.dataset.lang === getLanguage()));
  }
}

function setupLanguageToggles(changeLanguage) {
  for (const button of document.querySelectorAll("[data-lang]")) {
    button.addEventListener("click", () => {
      if (button.dataset.lang !== getLanguage()) changeLanguage(button.dataset.lang);
    });
  }
}

function setupMobileMenu() {
  const toggle = document.querySelector(".menu-toggle");
  const drawer = document.getElementById("mobile-nav");
  const closeButton = drawer.querySelector(".mobile-nav-close");
  const overlay = document.querySelector(".overlay");
  const background = document.querySelectorAll(".site-header, main, .site-footer");

  const setOpen = (open) => {
    drawer.classList.toggle("is-open", open);
    overlay.classList.toggle("is-visible", open);
    document.body.classList.toggle("is-locked", open);
    toggle.setAttribute("aria-expanded", String(open));
    drawer.inert = !open;
    background.forEach((element) => {
      element.inert = open;
    });
  };

  const open = () => {
    setOpen(true);
    closeButton.focus();
  };

  const close = () => {
    setOpen(false);
    toggle.focus();
  };

  toggle.addEventListener("click", open);
  closeButton.addEventListener("click", close);
  overlay.addEventListener("click", close);

  drawer.addEventListener("click", (event) => {
    if (event.target.closest(".mobile-links a, [data-palette-open]")) setOpen(false);
  }, { capture: true });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawer.classList.contains("is-open") && !event.defaultPrevented) close();
  });

  desktopLayout.addEventListener("change", (event) => {
    if (event.matches && drawer.classList.contains("is-open")) setOpen(false);
  });
}

/**
 * A seção atual é a última cujo topo já passou do meio da tela: com as seções empilhadas, a da frente vence as que
 * estão presas atrás dela. Recalcula sempre que alguma seção cruza o meio da tela, em qualquer direção.
 */
function setupActiveLink() {
  const links = document.querySelectorAll(".nav-links a, .mobile-links a");
  const sections = [...document.querySelectorAll("main > section[id]")];
  let current = null;

  const observer = new IntersectionObserver(
    () => {
      const middle = window.innerHeight / 2;
      const section = sections.findLast((item) => item.getBoundingClientRect().top <= middle);
      if (!section || section === current) return;
      current = section;
      markCurrent(links, `#${section.id}`);
      record("visitor.scroll", { section: section.id });
    },
    { rootMargin: "-50% 0px -50% 0px" }
  );

  sections.forEach((section) => observer.observe(section));
}

function markCurrent(links, hash) {
  for (const link of links) {
    if (link.getAttribute("href") === hash) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}
