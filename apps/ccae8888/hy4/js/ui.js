export function initUI(sceneApi) {
  const header = document.getElementById("site-header");
  const navLinks = [...document.querySelectorAll(".nav a")];
  const sections = [...document.querySelectorAll("main > section")];

  function updateHeader() {
    header.classList.toggle("is-scrolled", window.scrollY > 30);
    const marker = window.scrollY + window.innerHeight * 0.35;
    let current = "";
    sections.forEach((section) => {
      if (section.offsetTop <= marker && section.offsetTop + section.offsetHeight > marker) {
        current = section.id;
      }
    });
    navLinks.forEach((link) => {
      link.classList.toggle("is-current", link.getAttribute("href") === `#${current}`);
    });
  }

  window.addEventListener("scroll", updateHeader, { passive: true });
  window.addEventListener("resize", updateHeader);
  updateHeader();

  document.querySelectorAll("[data-story-step]").forEach((button) => {
    button.addEventListener("click", () => sceneApi.scrollToStory(Number(button.dataset.storyStep)));
  });

  const form = document.getElementById("contact-form");
  const status = document.getElementById("form-status");
  const fields = [...form.querySelectorAll(".field")];

  form.addEventListener("pointermove", (event) => {
    const rect = form.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    form.style.setProperty("--form-rx", `${(0.5 - y) * 5}deg`);
    form.style.setProperty("--form-ry", `${(x - 0.5) * 7}deg`);
    form.style.setProperty("--form-mx", `${x * 100}%`);
    form.style.setProperty("--form-my", `${y * 100}%`);
  });

  form.addEventListener("pointerleave", () => {
    form.style.setProperty("--form-rx", "0deg");
    form.style.setProperty("--form-ry", "0deg");
  });

  fields.forEach((field) => {
    field.addEventListener("pointermove", (event) => {
      const rect = field.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      field.style.setProperty("--rx", `${(0.5 - y) * 6}deg`);
      field.style.setProperty("--ry", `${(x - 0.5) * 8}deg`);
      field.style.setProperty("--mx", `${x * 100}%`);
      field.style.setProperty("--my", `${y * 100}%`);
    });
    field.addEventListener("pointerleave", () => {
      field.style.setProperty("--rx", "0deg");
      field.style.setProperty("--ry", "0deg");
      field.style.setProperty("--mx", "50%");
      field.style.setProperty("--my", "50%");
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    status.textContent = "Signal received — expect a reply soon.";
    status.classList.add("is-success");
    const button = form.querySelector(".button--send");
    button.innerHTML = 'Signal sent <span aria-hidden="true">✓</span>';
    form.animate(
      [
        { transform: getComputedStyle(form).transform, filter: "brightness(1)" },
        { filter: "brightness(1.45)" },
        { filter: "brightness(1)" }
      ],
      { duration: 700, easing: "ease-out" }
    );
  });
}
