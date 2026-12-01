document.addEventListener("DOMContentLoaded", init);

const PAGES = ["portfolio", "resume", "about"];
const DEFAULT_PAGE = "portfolio";

function init()
{
    window.addEventListener("hashchange", showPageFromHash);
    showPageFromHash();
}

// Swap #pageContent for a copy of the <template id="page-NAME"> block.
// Uses the URL hash (#portfolio, #resume, #about) so links and the back button work.
function showPageFromHash()
{
    const requested = window.location.hash.slice(1);
    const page = PAGES.includes(requested) ? requested : DEFAULT_PAGE;

    const template = document.getElementById(`page-${page}`);
    const content = document.getElementById("pageContent");
    content.replaceChildren(template.content.cloneNode(true));

    document.querySelectorAll(".nav a").forEach(link => {
        link.classList.toggle("active", link.dataset.page === page);
    });

    if (page === "portfolio")
        loadActivities();
}

let activitiesData = null;

function loadActivities()
{
    const dataPromise = activitiesData
        ? Promise.resolve(activitiesData)
        : fetch("./assets/content/activities.json").then(response => response.json());

    dataPromise
        .then(data => {
            activitiesData = data;
            const container = document.getElementById("activityContainer");
            if (!container) return; // navigated away before the fetch finished

            container.replaceChildren();

            // activities is a list of single-key objects: [{"games": [...]}, {"projects": [...]}, ...]
            data.activities.forEach(category => {
                Object.entries(category).forEach(([name, items]) => {
                    container.append(buildActivitySection(name, items));
                });
            });
        })
        .catch(error => console.error("Couldn't fetch JSON content: ", error));
}

function buildActivitySection(name, items)
{
    const section = document.createElement("section");
    section.className = "activity-section";

    const heading = document.createElement("h2");
    heading.className = "section-title";
    heading.textContent = name.charAt(0).toUpperCase() + name.slice(1);

    const list = document.createElement("div");
    list.className = "activity-list";
    items.forEach(activity => list.append(buildActivityCard(activity)));

    section.append(heading, list);
    return section;
}

// One listing: a card with its title and link on top, the description, then the gallery (if any).
function buildActivityCard(activity)
{
    const card = document.createElement("article");
    card.className = "activity-card";

    const header = document.createElement("header");
    header.className = "activity-header";

    const title = document.createElement("h3");
    title.className = "activity-title gradText";
    title.textContent = activity.title;

    const link = buildActivityLink(activity.link);
    link.classList.add("activity-link");

    header.append(title, link);

    const desc = document.createElement("p");
    desc.className = "activity-desc";
    desc.textContent = activity.desc;

    card.append(header, desc);

    if (activity.images)
        loadGallery(activity.images, card);

    return card;
}

// A link written as "<some text>" isn't a real URL: show the text in its place instead.
function buildActivityLink(link)
{
    const placeholder = /^<(.*)>$/.exec((link ?? "").trim());
    if (placeholder || !link)
    {
        const text = document.createElement("span");
        text.className = "gradText";
        text.textContent = placeholder ? `[${placeholder[1]}]` : "";
        return text;
    }

    const anchor = document.createElement("a");
    anchor.href = link;
    anchor.className = "gradText";
    anchor.textContent = "[link]";
    return anchor;
}

// Each image folder holds an images.json manifest listing its files, e.g. ["1.png", "2.jpg"].
// Folders without a manifest (or with an empty one) just show no gallery.
function loadGallery(folder, parent)
{
    const base = folder.replace(/\/+$/, "");

    fetch(`./${base}/images.json`)
        .then(response => response.ok ? response.json() : [])
        .then(files => {
            if (!Array.isArray(files) || files.length === 0) return;
            const images = files.map(file => ({ src: `./${base}/${file}`, alt: file }));
            parent.append(buildGallery(images));
        })
        .catch(error => console.error(`Couldn't load gallery for ${base}: `, error));
}

const GALLERY_VISIBLE = 3;      // images fully shown at once
const GALLERY_PEEK = 3;         // % of the gallery width given to each faded neighbour
const GALLERY_CLONES = GALLERY_VISIBLE + 1; // copies at each end so looping never shows a gap
const GALLERY_SLIDE_MS = 400;   // keep in sync with .gallery-track transition in styles.css

// A carousel showing 3 images at a time. With more than 3 images it gets
// prev/next arrows, loops forever, and peeks the neighbouring images (faded) at the edges.
function buildGallery(images)
{
    const gallery = document.createElement("div");
    gallery.className = "gallery";

    const viewport = document.createElement("div");
    viewport.className = "gallery-viewport";

    const track = document.createElement("div");
    track.className = "gallery-track";

    const n = images.length;
    const loops = n > GALLERY_VISIBLE;

    // Track order: [last few clones] [real images] [first few clones]
    const order = loops
        ? [
            ...Array.from({ length: GALLERY_CLONES }, (_, j) => ((n - GALLERY_CLONES + j) % n + n) % n),
            ...images.map((_, i) => i),
            ...Array.from({ length: GALLERY_CLONES }, (_, j) => j % n),
          ]
        : images.map((_, i) => i);

    order.forEach(realIndex => {
        const slide = document.createElement("button");
        slide.type = "button";
        slide.className = "gallery-slide";
        slide.setAttribute("aria-label", `View image ${realIndex + 1} of ${n}`);

        const img = document.createElement("img");
        img.src = images[realIndex].src;
        img.alt = images[realIndex].alt;
        img.loading = "lazy";
        img.draggable = false;

        slide.append(img);
        slide.addEventListener("click", () => openLightbox(images, realIndex));
        track.append(slide);
    });

    viewport.append(track);
    gallery.append(viewport);

    if (!loops)
        return gallery;

    gallery.classList.add("gallery-looping");
    const slideWidth = (100 - 2 * GALLERY_PEEK) / GALLERY_VISIBLE;
    track.style.setProperty("--slide-width", `${slideWidth}%`);

    let position = GALLERY_CLONES; // track index of the leftmost fully visible slide
    let busy = false;

    const place = animate => {
        if (!animate) track.style.transition = "none";
        track.style.transform = `translateX(${GALLERY_PEEK - position * slideWidth}%)`;
        if (!animate)
        {
            track.offsetWidth; // force reflow so the jump isn't animated
            track.style.transition = "";
        }
    };

    const step = delta => {
        if (busy) return;
        busy = true;
        position += delta;
        place(true);

        setTimeout(() => {
            // Slid onto a clone: silently jump to the real image it copies.
            if (position >= GALLERY_CLONES + n) position -= n;
            if (position < GALLERY_CLONES) position += n;
            place(false);
            busy = false;
        }, GALLERY_SLIDE_MS);
    };

    gallery.append(
        buildArrow("prev", "Previous images", () => step(-1)),
        buildArrow("next", "Next images", () => step(1)),
    );

    place(false);
    return gallery;
}

function buildArrow(direction, label, onClick)
{
    const arrow = document.createElement("button");
    arrow.type = "button";
    arrow.className = `gallery-arrow gallery-arrow-${direction}`;
    arrow.setAttribute("aria-label", label);
    arrow.textContent = direction === "prev" ? "\u2039" : "\u203A";
    arrow.addEventListener("click", onClick);
    return arrow;
}

// One shared full-screen viewer. Click an image to open; arrows / arrow keys loop
// through that gallery; click the backdrop, the X, or press Escape to close.
let lightbox = null;

function openLightbox(images, index)
{
    if (!lightbox)
        lightbox = createLightbox();

    lightbox.images = images;
    lightbox.show(index);
    lightbox.root.classList.add("open");
    document.body.classList.add("lightbox-open");
    lightbox.root.focus();
}

function createLightbox()
{
    const root = document.createElement("div");
    root.className = "lightbox";
    root.tabIndex = -1;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");

    const img = document.createElement("img");
    img.className = "lightbox-image";

    const counter = document.createElement("div");
    counter.className = "lightbox-counter";

    const close = document.createElement("button");
    close.type = "button";
    close.className = "lightbox-close";
    close.setAttribute("aria-label", "Close");
    close.textContent = "\u00D7";

    const state = { root, images: [], index: 0 };

    state.show = index => {
        const n = state.images.length;
        state.index = ((index % n) + n) % n;
        img.classList.remove("shown");
        img.src = state.images[state.index].src;
        img.alt = state.images[state.index].alt;
        counter.textContent = `${state.index + 1} / ${n}`;
        root.classList.toggle("single", n < 2);
    };

    const hide = () => {
        root.classList.remove("open");
        document.body.classList.remove("lightbox-open");
    };

    img.addEventListener("load", () => img.classList.add("shown"));

    const prev = buildArrow("prev", "Previous image", () => state.show(state.index - 1));
    const next = buildArrow("next", "Next image", () => state.show(state.index + 1));
    prev.classList.add("lightbox-arrow");
    next.classList.add("lightbox-arrow");

    close.addEventListener("click", hide);
    root.addEventListener("click", event => {
        if (event.target === root) hide(); // backdrop only
    });
    root.addEventListener("keydown", event => {
        if (event.key === "Escape") hide();
        else if (event.key === "ArrowLeft") state.show(state.index - 1);
        else if (event.key === "ArrowRight") state.show(state.index + 1);
    });

    root.append(img, prev, next, close, counter);
    document.body.append(root);
    return state;
}

function getRandomColor()
{
    return '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');
}

function setBG()
{
    const colors = Array.from({length:5}, () => getRandomColor());
    const style = `linear-gradient(-45deg, ${colors.join(', ')})`;

    document.documentElement.style.setProperty("--bgColors", style);
}