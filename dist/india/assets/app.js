(() => {
  const root = document.documentElement;
  const savedTheme = localStorage.getItem("pw-theme");
  if (savedTheme === "dark" || (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
    root.setAttribute("data-theme", "dark");
  }

  const themeBtn = document.getElementById("themeToggle");
  if (themeBtn) {
    const syncLabel = () => {
      const isDark = root.getAttribute("data-theme") === "dark";
      themeBtn.textContent = isDark ? "Light" : "Dark";
    };
    syncLabel();
    themeBtn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      if (next === "dark") {
        root.setAttribute("data-theme", "dark");
      } else {
        root.removeAttribute("data-theme");
      }
      localStorage.setItem("pw-theme", next);
      syncLabel();
    });
  }

  const searchInput = document.getElementById("searchInput");
  const catButtons = document.querySelectorAll("[data-filter-cat]");
  const cards = document.querySelectorAll("[data-article-card]");
  const emptyState = document.getElementById("emptyState");

  let activeCat = "all";

  const applyFilters = () => {
    if (!cards.length) return;
    const query = (searchInput?.value || "").trim().toLowerCase();
    let visible = 0;

    cards.forEach((card) => {
      const cat = (card.getAttribute("data-category") || "").toLowerCase();
      const text = (card.textContent || "").toLowerCase();
      const matchesCat = activeCat === "all" || cat === activeCat;
      const matchesQuery = !query || text.includes(query);
      const show = matchesCat && matchesQuery;
      card.classList.toggle("hidden", !show);
      if (show) visible += 1;
    });

    if (emptyState) {
      emptyState.classList.toggle("hidden", visible > 0);
    }
  };

  catButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCat = (btn.getAttribute("data-filter-cat") || "all").toLowerCase();
      catButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      applyFilters();
    });
  });

  if (searchInput) {
    searchInput.addEventListener("input", applyFilters);
  }

  const copyBtn = document.getElementById("copyLinkBtn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        copyBtn.textContent = "Link Copied";
        setTimeout(() => {
          copyBtn.textContent = "Copy Link";
        }, 1800);
      } catch {
        copyBtn.textContent = "Copied";
      }
    });
  }
})();
