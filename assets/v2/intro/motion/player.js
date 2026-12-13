/* This is an offline motion proof. No storage, requests, or game actions. */
(() => {
  "use strict";
  const one = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const aperture = one(".aperture");
  const stage = one(".projection");
  const scenes = all(".projection article");
  const chapters = all(".chapters button");
  const play = one("#play");
  const seek = one(".seek input");
  const timer = one("#time");
  const name = one("#player");
  const hint = one("#nameHint");
  const passName = one(".printed-name");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const starts = [0, 5500, 9800, 14000, 22100, 25300, 29000];
  const end = starts.at(-1);
  const tracks = scenes.map(() => []);
  const out = "cubic-bezier(.18,.79,.24,1)";
  const pop = "cubic-bezier(.2,.94,.34,1.15)";
  const glide = "cubic-bezier(.39,.03,.32,1)";
  let current = -1;
  let elapsed = 0, running = false, epoch = 0, raf = 0, ready = false;
  let pending = false, lastReading = "", stopAtForm = false;

  // One clock controls all layers. Seeking also works mid-pan and while paused.
  function cue(shot, target, from, duration, frames, easing = out) {
    const el = typeof target === "string" ? one(target) : target;
    const animation = el.animate(frames, { duration, easing, fill:"both" });
    animation.pause();
    tracks[shot].push({ animation, from, duration });
  }
  function enter(shot, selector, from, offset, final = "none", time = 420) {
    cue(shot, selector, from, time, [
      { opacity:0, transform:offset },
      { opacity:1, transform:final }
    ], pop);
  }
  function buildTimeline() {
    // The hands and floating keyboard are one rigid cel. The room stays fixed.
    cue(0, ".operator", 0, 5500, [0,1,2,3,4].map((i) => ({
      transform:"translateY(" + (i%2 ? -6 : 6) + "px)",
      easing:"ease-in-out"
    })), "linear");
    cue(0, ".ringInset img", 0, 880, [{transform:"scale(1.18)"},{transform:"scale(1)"}]);
    enter(0, ".ping", 210, "rotate(-24deg) scale(.42)", "rotate(-17deg) skewX(-16deg)", 355);
    enter(0, ".hello", 520, "translateY(35px) rotate(-3deg)", "rotate(-1deg)");
    enter(0, "#welcome .cta", 1080, "translateY(20px)");
    cue(1, ".contactWave", 0, 940, [
      { transform:"scale(.45)", opacity:0 },
      { transform:"scale(.9)", opacity:.95, offset:.23 },
      { transform:"scale(2.6)", opacity:0 }
    ], "ease-out");
    enter(1, ".profile", 15, "translateY(14px)");
    enter(1, "#registration .cta", 410, "translateY(18px)");
    // The pass slides down from behind the slot. Its photograph is a static print.
    enter(2, ".issued-pass", 230, "translateY(-306px) rotate(0deg) scale(.8)", "rotate(-5deg)", 820);
    enter(2, "#issued .big", 820, "translateY(-14px) rotate(-7deg)", "rotate(-4deg)");
    enter(2, ".farewell", 1080, "translateY(12px)");
    enter(2, "#issued .cta", 1400, "translateY(18px)");
    // Bottom anchoring ensures the street rests exactly against the frame.
    // Pan finishes at 4.95s. Both lines of the title remain hidden until 5.2s.
    cue(3, ".cityArt", 250, 4700, [
      { transform:"translate3d(14px,611px,0) scale(1.45)" },
      { transform:"translate3d(-34px,0px,0) scale(1)" }
    ], glide);
    cue(3, ".leading", 100, 2650, [
      { transform:"translate3d(-5px,80px,0)" },
      { transform:"translate3d(-108px,-260px,0)" }
    ], "cubic-bezier(.34,0,.56,1)");
    cue(3, ".trailing", 220, 3080, [
      { transform:"translate3d(28px,28px,0) scaleX(-1)" },
      { transform:"translate3d(4px,-260px,0) scaleX(-1)" }
    ], "ease-in-out");
    enter(3, ".placeName strong", 5200, "translateY(-13px) scale(.91)", "none", 600);
    enter(3, ".placeName span", 5600, "translateY(16px)", "none", 540);
    enter(4, "#starter .ribbon", 0, "translateY(-25px) rotate(-6deg)", "rotate(-4deg)");
    enter(4, "#starter .big", 180, "scale(.84)", "rotate(-4deg)");
    enter(4, ".pack", 220, "translateY(125px) rotate(7deg) scale(.8)", "none", 780);
    enter(4, ".seam", 950, "translateY(-8px)");
    enter(4, ".instruction", 1100, "translateY(12px)");
    enter(5, ".card", 0, "translateY(110px) rotate(-5deg) scale(.88)", "rotate(4deg)", 680);
    enter(5, "#book .big", 440, "translateY(-16px) rotate(-7deg)", "rotate(-4deg)");
    enter(5, ".bookTip", 790, "translateY(12px)");
    enter(5, "#book .cta", 1040, "translateY(16px)");
  }

  function sizeStage() {
    stage.style.transform = "scale(" + aperture.getBoundingClientRect().width / 390 + ")";
  }
  function printPass() {
    const value = name.value.trim() || "南风";
    one(".idPhoto").src = one(".choices :checked + img").src;
    passName.textContent = value;
    one(".farewell span").textContent = value;
    const space = one(".issued-pass").clientWidth * .37;
    passName.style.transform = "translateY(-50%) scale(" +
      Math.min(1, space / Math.max(1, passName.scrollWidth)) + ")";
  }
  function clock(ms) {
    return "00:" + String(Math.floor(ms/1000)).padStart(2,"0");
  }
  function draw(at) {
    elapsed = Math.max(0, Math.min(at, end));
    const next = starts.findIndex(t => t > elapsed);
    const index = next < 0 ? scenes.length - 1 : next - 1;
    const local = elapsed - starts[index];
    if (current !== index) {
      if (current >= 0) {
        scenes[current].hidden = true;
        chapters[current].removeAttribute("aria-current");
      }
      current = index;
      chapters[current].setAttribute("aria-current", "step");
      scenes[current].hidden = false;
      if (current === 2) printPass();
    }
    for (const { animation, from, duration } of tracks[current]) {
      const t = reduce.matches ? duration : Math.max(0, Math.min(duration, local - from));
      if (t !== animation.currentTime) animation.currentTime = t;
    }
    const flash = Math.max(0, 1 - Math.abs(elapsed - starts[3]) / 370);
    one(".lightPass").style.opacity = reduce.matches ? 0 : flash * flash;
    const reading = clock(elapsed) + " / " + clock(end);
    if (reading !== lastReading) {
      timer.textContent = lastReading = reading;
      seek.setAttribute("aria-valuetext", reading);
    }
    seek.value = String(elapsed);
    seek.style.setProperty("--value", (elapsed / end * 100) + "%");
  }
  function tick(now) {
    if (!running) return;
    if (stopAtForm && now - epoch >= starts[1] + 1100) {
      draw(starts[1] + 1100);
      pause();
      return;
    }
    draw(now - epoch);
    if (elapsed >= end) pause();
    else raf = requestAnimationFrame(tick);
  }
  function pause() {
    cancelAnimationFrame(raf);
    stopAtForm = false;
    running = false;
    play.textContent = elapsed >= end ? "重播" : "播放";
  }
  function resume() {
    if (!ready) return;
    if (elapsed >= end) draw(0);
    cancelAnimationFrame(raf);
    epoch = performance.now() - elapsed;
    running = true;
    play.textContent = "暂停";
    raf = requestAnimationFrame(tick);
  }
  function jump(index) {
    if (!ready) return;
    pause();
    draw(starts[index]);
    resume();
  }
  function toggle() {
    if (running) pause();
    else resume();
  }
  function edit() {
    if (current !== 1) return;
    pause();
    draw(Math.max(elapsed, starts[1] + 1100));
    hint.textContent = "这个名字会印在通行证上。";
    hint.classList.remove("error");
  }
  function accept() {
    if (!name.value.trim()) {
      edit();
      name.focus();
      hint.textContent = "先输入你在岛上使用的名字。";
      hint.classList.add("error");
      return;
    }
    name.blur();
    jump(2);
  }
  play.addEventListener("click",toggle);
  one("#again").addEventListener("click",() => jump(Math.max(0,current)));
  chapters.forEach((button,i) => button.addEventListener("click",() => jump(i)));
  seek.max = end;
  seek.addEventListener("input", () => {
    if (!ready) return;
    pause();
    draw(Number(seek.value));
    play.textContent = elapsed >= end ? "重播" : "播放";
  });
  one("#welcome .cta").onclick = () => { jump(1); stopAtForm = true; };
  one(".profile").addEventListener("focusin", edit);
  one(".profile").addEventListener("input", edit);
  one(".choices").addEventListener("pointerdown",edit);
  name.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.isComposing) accept();
  });
  one("#registration .cta").onclick = accept;
  one("#issued .cta").onclick = () => jump(3);
  one("#book .cta").onclick = () => jump(0);
  one("#starter .instruction").onclick = () => jump(5);
  const pack = one("#starter");
  let startX = null;
  pack.addEventListener("pointerdown",e => {
    if (e.target.closest(".pack,.seam")) startX = e.clientX;
  });
  pack.addEventListener("pointercancel",() => { startX = null; });
  pack.addEventListener("pointerup",e => {
    if (startX !== null && (e.target.closest(".pack,.seam") || Math.abs(e.clientX - startX) > 30)) jump(5);
    startX = null;
  });
  document.addEventListener("keydown",e => {
    if (e.target.closest("input") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === "Space" && !e.target.closest("button")) { e.preventDefault(); toggle(); }
    if (e.key === "ArrowRight") jump(Math.min(5,current+1));
    if (e.key === "ArrowLeft") jump(Math.max(0,current-1));
  });
  document.addEventListener("visibilitychange",() => {
    if (document.hidden) { pending = running; pause(); }
    else if (pending) { pending = false; resume(); }
  });
  reduce.addEventListener("change",() => { pause(); draw(elapsed); });
  new ResizeObserver(sizeStage).observe(aperture);
  async function init() {
    sizeStage();
    await Promise.all([document.fonts.ready,...all(".projection img").map(img => img.decode())]);
    buildTimeline();
    ready = true;
    const initial = location.hash === "#city" ? 3 : 0;
    draw(starts[initial]);
    document.body.classList.add("ready");
    if (!reduce.matches) {
      if (document.hidden) pending = true;
      else resume();
    }
  }
  init().catch(error => {
    one(".loading").textContent = "画面未载入，请用完整的离线版打开。";
    console.error(error);
  });
})();
