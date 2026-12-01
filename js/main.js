(function () {
  var header = document.querySelector("[data-header]");
  var toggle = document.querySelector("[data-nav-toggle]");
  var nav = document.querySelector("[data-nav]");
  var year = document.querySelector("[data-year]");
  var form = document.getElementById("contact-form");
  var status = document.getElementById("form-status");
  var flow = document.querySelector("[data-flow]");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (year) {
    year.textContent = String(new Date().getFullYear());
  }

  function onScroll() {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 8);
  }

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  function setNavOpen(open) {
    if (!toggle || !nav) return;
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    nav.classList.toggle("is-open", open);
    var label = toggle.querySelector(".visually-hidden");
    if (label) label.textContent = open ? "Close menu" : "Menu";
  }

  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      setNavOpen(toggle.getAttribute("aria-expanded") !== "true");
    });

    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) setNavOpen(false);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setNavOpen(false);
        toggle.focus();
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth >= 760) setNavOpen(false);
    });
  }

  var sectionLinks = Array.prototype.slice.call(
    document.querySelectorAll('.site-nav__list a[href^="#"]')
  );
  var sections = sectionLinks
    .map(function (link) {
      return document.querySelector(link.getAttribute("href"));
    })
    .filter(Boolean);

  if ("IntersectionObserver" in window && sections.length) {
    var current = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          sectionLinks.forEach(function (link) {
            var active = link.getAttribute("href") === "#" + entry.target.id;
            if (active) link.setAttribute("aria-current", "true");
            else link.removeAttribute("aria-current");
          });
        });
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: 0 }
    );
    sections.forEach(function (section) {
      current.observe(section);
    });
  }

  if (flow && !reduceMotion) {
    var steps = Array.prototype.slice.call(flow.children);
    var index = 0;
    window.setInterval(function () {
      steps[index].classList.remove("is-active");
      index = (index + 1) % steps.length;
      steps[index].classList.add("is-active");
    }, 2600);
  }

  var rules = [
    {
      name: "name",
      test: function (value) {
        return value.trim().length > 1;
      },
      message: "Enter your name.",
    },
    {
      name: "email",
      test: function (value) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
      },
      message: "Enter a valid email address.",
    },
    {
      name: "message",
      test: function (value) {
        return value.trim().length >= 12;
      },
      message: "Add a sentence or two about the work.",
    },
  ];

  function clearField(field) {
    var input = form.elements[field.name];
    var error = document.getElementById(field.name + "-error");
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
    if (error) {
      error.hidden = true;
      error.textContent = "";
    }
  }

  function showError(field) {
    var input = form.elements[field.name];
    var error = document.getElementById(field.name + "-error");
    input.setAttribute("aria-invalid", "true");
    if (error) {
      error.hidden = false;
      error.textContent = field.message;
      input.setAttribute("aria-describedby", error.id);
    }
  }

  if (form && status) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      status.textContent = "";
      status.classList.remove("is-success");

      var firstInvalid = null;
      var valid = true;

      rules.forEach(function (field) {
        var value = form.elements[field.name].value;
        if (field.test(value)) {
          clearField(field);
        } else {
          valid = false;
          showError(field);
          if (!firstInvalid) firstInvalid = form.elements[field.name];
        }
      });

      if (!valid) {
        status.textContent = "Check the highlighted fields.";
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      var name = form.elements.name.value.trim();
      form.reset();
      rules.forEach(clearField);
      status.classList.add("is-success");
      status.textContent =
        "Thanks, " +
        name +
        ". This preview stays in your browser. To reach the studio, email hello@northline.example.";
    });

    form.addEventListener("input", function () {
      if (status.classList.contains("is-success")) {
        status.textContent = "";
        status.classList.remove("is-success");
      }
    });
  }
})();
