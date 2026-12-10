// The two side columns.
//   Left, the art panel: which episode, Akira's sprite, where he is.
//   Right, the status column: the menu, the objective, credits, the
//   health / stamina / aether bars, yield level and his condition.
// During a fight combat-ui.js fills the "fight-slot" in each column instead.
//
// The art panel has no background art yet. When the location art arrives,
// re-enable the commented-out block in style.css ("Background art").

(() => {
"use strict";

const { DATA } = LOU.data;
const { getState, getVitals } = LOU.state;
const { describe } = LOU.combat;
const { el, icon } = LOU.ui;
const { SpriteActor } = LOU.sprites;
const { getSettings, setSetting } = LOU.settings;
let refs = null;
let portraitActor = null;
let lastTip = -1;
let portraitDown = false;

const features = () => DATA.game?.features ?? {};
const achievementsMenuName = () => DATA.game?.achievementsMenu ?? "Achievements";

// Roman numerals for the episode label ("Episode II").
function roman(n) {
    const table = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    let out = "";
    let left = Number(n) || 0;
    for (const [value, letters] of table) while (left >= value) { out += letters; left -= value; }
    return out || String(n);
}

// A few dozen tiny gold and violet specks drifting behind Akira: the aether.
// They are random each time the game loads, so no two sessions look the same.
function motes(count) {
    return Array.from({ length: count }, () => el("span", {
        class: `mote${Math.random() < 0.3 ? " is-violet" : ""}${Math.random() < 0.25 ? " is-big" : ""}`,
        style: {
            left: `${(Math.random() * 100).toFixed(1)}%`,
            top: `${(Math.random() * 80).toFixed(1)}%`,
            animationDelay: `${(-Math.random() * 6).toFixed(2)}s`,
        },
    }));
}

function mountSidebar(container, { onMenu }) {
    // ---- left column: the art panel ----------------------------------------
    // "portrait" keeps its old name so the location art can hook into
    // data-ground later, like before.
    const portrait = el(
        "div",
        { class: "portrait", dataset: { ground: "none" } },
        el("div", { class: "motes" }, motes(40)),
        el("div", { class: "portrait-ground" }),
        el("div", { class: "portrait-anchor" })
    );
    const collapseBtn = el(
        "button",
        { class: "icon-btn sidebar-collapse", type: "button", "aria-label": "Hide the art panel", title: "Hide the art panel", onclick: () => toggleCollapsed() },
        icon("chevronLeft")
    );
    const episode = el("div", { class: "art-episode" });
    const caption = el("div", { class: "art-caption" });
    // Phones only: the bars sit next to Akira in the band at the top.
    const miniBars = el("div", { class: "art-bars" });

    const artPanel = document.getElementById("art-panel");
    artPanel.replaceChildren(
        el("div", { class: "art-story" }, episode, collapseBtn, portrait, caption, miniBars),
        // Filled by combat-ui.js during a fight (Akira in his fighting pose).
        el("div", { class: "fight-slot fight-slot-you" })
    );

    // ---- right column: menu and status -------------------------------------
    const objective = el("div", { class: "sb-objective" });
    const money = el("div", { class: "sb-money" });
    const bars = el("div", { class: "sb-bars" });
    const yieldRow = el("div", { class: "sb-yield" });
    const conditions = el("div", { class: "sb-conditions" });
    const tip = el("p", { class: "sb-tip" });

    // Plain text links in two columns: story menus on the left,
    // Save / Load / Settings on the right.
    const menuItems = [
        ["character", "Character"],
        ["save", "Save"],
        ["objectives", "Objectives"],
        ["load", "Load"],
        features().journal ? ["journal", "Journal"] : ["achievements", achievementsMenuName()],
        features().settings ? ["settings", "Settings"] : null,
        ["credits", "Credits"],
    ].filter(Boolean);
    const menuButtons = {};
    const menu = el(
        "nav",
        { class: "sb-menu", "aria-label": "Game menu" },
        menuItems.map(([id, label]) => {
            const btn = el("button", { class: "sb-menu-btn", type: "button", onclick: () => onMenu(id) }, el("span", { text: label }));
            menuButtons[id] = btn;
            return btn;
        })
    );

    const version = el("div", { class: "sb-version", text: `v${DATA.game?.version ?? "?"} ${DATA.game?.build ?? ""}`.trim() });

    container.replaceChildren(
        // Filled by combat-ui.js during a fight (the opponent).
        el("div", { class: "fight-slot fight-slot-foe" }),
        el(
            "div",
            { class: "sb-scroll" },
            menu,
            el("div", { class: "sb-status" },
                objective,
                money,
                bars,
                yieldRow,
                conditions,
                features().tips ? tip : null)
        ),
        version
    );

    portraitActor?.destroy();
    // Drawn twice its real size so the pixel art fills the panel.
    portraitActor = new SpriteActor("akira", { scale: 2 });
    portraitDown = false;
    portrait.querySelector(".portrait-anchor").append(portraitActor.el);

    // Expand rail: the button that brings the art panel back.
    const rail = document.getElementById("sidebar-rail");
    rail.replaceChildren(
        el("button", { class: "icon-btn", type: "button", "aria-label": "Show the art panel", title: "Show the art panel", onclick: () => setCollapsed(false) }, icon("chevronRight"))
    );

    refs = { portrait, episode, caption, miniBars, objective, money, bars, yieldRow, conditions, tip, menuButtons };
    applyCollapsed();
    updateSidebar({ newTip: true });
}

// Hide or show the sidebar. setCollapsed(true) hides it, setCollapsed(false)
// brings it back; toggleCollapsed() flips whichever it is now.
function setCollapsed(collapsed) {
    setSetting("portraitCollapsed", Boolean(collapsed));
    applyCollapsed();
}

function toggleCollapsed() {
    setCollapsed(!getSettings().portraitCollapsed);
}

function applyCollapsed() {
    document.getElementById("app")?.classList.toggle("sidebar-collapsed", Boolean(getSettings().portraitCollapsed));
}

// One labelled bar, e.g. "Stamina  80 / 105" with a fill showing how much is
// left. Each vital has its own colour (set in style.css by its name); below a
// quarter full the bar gets "is-low" and starts to pulse.
function vitalBar(name, { current, max }) {
    const label = name[0].toUpperCase() + name.slice(1);
    const pct = max ? Math.round((current / max) * 100) : 0;
    return el(
        "div",
        { class: `sb-bar sb-bar-${name}${pct < 25 ? " is-low" : ""}`, title: `${label}: ${current} / ${max}` },
        el("div", { class: "sb-bar-head" },
            el("span", { class: "sb-bar-label", text: label }),
            el("span", { class: "sb-bar-value", text: `${current} / ${max}` })),
        el("div", { class: "sb-bar-track" }, el("div", { class: "sb-bar-fill", style: { width: `${pct}%` } }))
    );
}

// Every line for the Condition list: one for health, one for stamina
// once it's low, then any story conditions.
function conditionLines() {
    const s = getState();
    const v = getVitals();
    const table = DATA.player?.conditionText ?? {};
    const lines = [];
    for (const name of ["health", "stamina"]) {
        const d = describe(table[name], v[name].max ? v[name].current / v[name].max : 0);
        if (d.text) lines.push(d);
    }
    for (const id of s.activeConditions ?? []) {
        const [text, tone] = DATA.player?.conditions?.[id] ?? [id, ""];
        lines.push({ text, tone });
    }
    return lines;
}

function updateSidebar({ newTip = false } = {}) {
    if (!refs) return;
    const s = getState();
    const loc = DATA.locations?.[s.location];

    refs.portrait.dataset.ground = loc?.ground ?? "none";
    refs.episode.textContent = `Episode ${roman(s.episode)}`;
    // replaceChildren() would print a missing region as the word "null",
    // so empty slots are filtered out first.
    refs.caption.replaceChildren(...[
        el("div", { class: "art-place", text: loc?.name ?? "Unknown" }),
        loc?.region ? el("div", { class: "art-region", text: loc.region }) : null,
    ].filter(Boolean));

    const v = getVitals();
    const down = v.health.current <= 0;
    if (portraitActor && down !== portraitDown) {
        portraitDown = down;
        if (down) portraitActor.play("defeat", { hold: true });
        else portraitActor.play("idle");
    }

    refs.objective.classList.toggle("is-empty", !s.objective);
    refs.objective.replaceChildren(
        el("span", { class: "sb-label", text: "Objective" }),
        el("div", { class: "sb-objective-text", text: s.objective ?? "Nothing pressing." })
    );
    refs.money.textContent = LOU.ui.credits(s.money ?? 0);

    // A labelled bar for each vital: the label and "72 / 100" on top,
    // the bar underneath showing how much is left.
    const vitals = ["health", "stamina", "aether"];
    refs.bars.replaceChildren(...vitals.map((name) => vitalBar(name, v[name])));
    refs.miniBars.replaceChildren(...vitals.map((name) => vitalBar(name, v[name])));

    refs.yieldRow.replaceChildren(
        el("span", { class: "sb-yield-label", text: "Yield level" }),
        el("span", { class: "sb-yield-value", text: String(s.yieldLevel ?? "???") })
    );

    refs.conditions.replaceChildren(
        el("span", { class: "sb-label", text: "Condition" }),
        el("ul", { class: "sb-condition-list" }, conditionLines().map((l) => el("li", { class: `tone-${l.tone || "calm"}`, text: l.text })))
    );

    if (newTip && features().tips) {
        const tips = (DATA.tips ?? []).filter((t) => typeof t === "string");
        if (tips.length) {
            let i;
            do { i = Math.floor(Math.random() * tips.length); } while (tips.length > 1 && i === lastTip);
            lastTip = i;
            refs.tip.replaceChildren(el("span", { class: "sb-tip-label", text: "Tip: " }), tips[i]);
        }
    }

    setBadge("objectives", s.objectiveUnread ? 1 : 0, "new objective");
    if (features().journal) setBadge("journal", s.codexUnread?.length ?? 0);
    else setBadge("achievements", (s.achievementsUnread ?? []).filter((f) => DATA.achievements?.[f]).length);
}

function setBadge(id, count, label = "new") {
    const btn = refs?.menuButtons[id];
    if (!btn) return;
    btn.querySelector(".badge")?.remove();
    if (count) btn.append(el("span", { class: "badge", text: id === "objectives" ? "!" : String(count), "aria-label": `${count} ${label}` }));
}

LOU.sidebar = { mountSidebar, updateSidebar, toggleCollapsed, setCollapsed, vitalBar, conditionLines, roman, motes };
})();
