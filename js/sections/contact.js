import { h } from "../core/dom.js";
import { label, t } from "../core/i18n.js";
import { contactLink, featuredContacts, isEmail } from "../core/links.js";

const STATUS_MESSAGES = {
  success: "contact.form.success",
  error: "contact.form.error",
};

let status = "idle";

export function setup() {
  const form = document.getElementById("contact-form");

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send(form);
  });

  form.addEventListener("input", () => {
    if (status === "success" || status === "error") setStatus("idle");
  });
}

/** Começa uma mensagem: preenche o assunto com `subject` e põe o foco no nome, sem rolar a página. */
export function startMessage(subject) {
  const form = document.getElementById("contact-form");
  form.elements.subject.value = subject;
  form.elements.name.focus({ preventScroll: true });
}

export function render({ profile }) {
  const contacts = featuredContacts(profile);
  const email = contacts.find(isEmail);
  const others = contacts.filter((contact) => !isEmail(contact));

  document.querySelector("#contact .contact-links").replaceChildren(
    ...[
      email && contactLink(email, "contact-email"),
      others.length > 0 && h("ul", { class: "contact-list" }, others.map(renderContact)),
    ].filter(Boolean)
  );
  renderStatus();
}

function renderContact(contact) {
  return h("li", {}, h("span", { class: "label" }, t(contact.label)), contactLink(contact, "link", contact.text));
}

async function send(form) {
  if (status === "sending") return;
  setStatus("sending");

  let response;
  try {
    response = await fetch(form.action, {
      method: "POST",
      body: new FormData(form),
      headers: { Accept: "application/json" },
    });
  } catch (error) {
    console.error("Falha de rede ao enviar o formulário de contato:", error);
    setStatus("error");
    return;
  }

  if (response.ok) {
    form.reset();
    setStatus("success");
    return;
  }

  console.warn(`O servidor de contato recusou o envio (HTTP ${response.status}):`, await response.text());
  setStatus("error");
}

function setStatus(next) {
  status = next;
  renderStatus();
}

function renderStatus() {
  const form = document.getElementById("contact-form");
  const button = form.querySelector('[type="submit"]');
  const message = form.querySelector(".form-status");
  const messageKey = STATUS_MESSAGES[status];

  button.disabled = status === "sending";
  button.textContent = label(status === "sending" ? "contact.form.sending" : "contact.form.submit");
  message.textContent = messageKey ? label(messageKey) : "";
  message.dataset.status = status;
}
