/**
 * hero-particles.js — Màn hình khởi động 3D chính giữa ("LOGIMENTOR" — 10.000 hạt)
 * - Three.js (hoặc fallback 3D Canvas 2D tự động nếu CDN bị chặn): 10.000 hạt xoay chậm -> tách ra -> hội tụ vào giữa màn hình thành chữ "LOGIMENTOR".
 * - Tự động mờ dần sang Trang chủ sau khi hoàn tất (~3,4 giây) hoặc ngay khi người dùng bấm "Vào trang chủ →" / cuộn chuột.
 * - Lenis + GSAP ScrollTrigger: Cuộn mượt & hiệu ứng xuất hiện thẻ trên Trang chủ.
 */
(function () {
  "use strict";

  function createGlowSpriteTexture(THREE) {
    const size = 64;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
    grad.addColorStop(0.30, "rgba(195, 246, 255, 0.94)");
    grad.addColorStop(0.65, "rgba(73, 185, 213, 0.44)");
    grad.addColorStop(1.0, "rgba(20, 43, 74, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function sampleTextCoordinates(word, worldWidth) {
    const off = document.createElement("canvas");
    const w = 1400;
    const h = 280;
    off.width = w;
    off.height = h;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 156px Inter, 'Segoe UI', Arial, sans-serif";
    ctx.fillText(word, w / 2, h / 2);

    const img = ctx.getImageData(0, 0, w, h).data;
    const rawPts = [];
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;

    const step = 2;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const alpha = img[(y * w + x) * 4 + 3];
        if (alpha > 128) {
          rawPts.push([x, y, alpha / 255]);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    for (let i = rawPts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = rawPts[i];
      rawPts[i] = rawPts[j];
      rawPts[j] = tmp;
    }

    const spanX = Math.max(1, maxX - minX);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const scale = worldWidth / spanX;

    return rawPts.map(pt => ({
      x: (pt[0] - centerX) * scale,
      y: -(pt[1] - centerY) * scale,
      weight: pt[2]
    }));
  }

  function initDataFlowSplash() {
    const stage = document.getElementById("heroParticleStage");
    const canvas = document.getElementById("heroParticleCanvas");
    const viewHome = document.getElementById("view-home");
    const skipBtn = document.getElementById("btnSkipSplashIntro");

    if (!stage || !canvas) return;

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    const Lenis = window.Lenis;
    const THREE = window.THREE;

    // Chỉ chạy màn hình khởi động khi mở trang chủ (#/ hoặc không có hash)
    const hash = window.location.hash || "";
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isLandingOnHome = (!hash || hash === "#" || hash === "#/") && !prefersReducedMotion;
    let isSplashActive = isLandingOnHome;
    let cleanupWebGLResources = null;

    let lenis = null;
    function syncLenisState() {
      if (!lenis) return;
      const homeVisible = viewHome ? viewHome.classList.contains("active") : true;
      const anyModalOpen = Boolean(document.querySelector(".modal-overlay.open"));
      if (homeVisible && !anyModalOpen && !isSplashActive) lenis.start();
      else lenis.stop();
    }

    function dismissSplash() {
      if (!isSplashActive) return;
      isSplashActive = false;
      stage.classList.add("splash-dismissed");
      syncLenisState();
      setTimeout(() => {
        stage.style.display = "none";
        if (typeof cleanupWebGLResources === "function") {
          cleanupWebGLResources();
          cleanupWebGLResources = null;
        }
      }, 800);
    }

    if (!isLandingOnHome) {
      stage.classList.add("splash-dismissed");
      stage.style.display = "none";
    }

    if (skipBtn) {
      skipBtn.addEventListener("click", dismissSplash);
    }
    stage.addEventListener("wheel", dismissSplash, { passive: true, once: true });
    stage.addEventListener("touchmove", dismissSplash, { passive: true, once: true });

    // ==================== HỆ THỐNG HẠT 3D (THREE.JS HOẶC CANVAS 2D FALLBACK) ====================
    if (isLandingOnHome) {
      const isMobile = window.innerWidth < 680;
      const TOTAL_PARTICLES = isMobile ? 3400 : 10000;
      const TEXT_COUNT = Math.floor(TOTAL_PARTICLES * 0.82);

      let renderer = null;
      if (THREE) {
        try {
          renderer = new THREE.WebGLRenderer({
            canvas,
            alpha: true,
            antialias: true,
            powerPreference: "high-performance"
          });
        } catch (_) {
          renderer = null;
        }
      }

      const vortexPos = new Float32Array(TOTAL_PARTICLES * 3);
      const scatterPos = new Float32Array(TOTAL_PARTICLES * 3);
      const targetPos = new Float32Array(TOTAL_PARTICLES * 3);
      const currentPos = new Float32Array(TOTAL_PARTICLES * 3);
      const colors = new Float32Array(TOTAL_PARTICLES * 3);
      const phases = new Float32Array(TOTAL_PARTICLES);

      function buildParticleArrays(worldWordWidth) {
        const glyphPts = sampleTextCoordinates("LOGIMENTOR", worldWordWidth);
        const glyphLen = Math.max(1, glyphPts.length);

        for (let i = 0; i < TOTAL_PARTICLES; i++) {
          const i3 = i * 3;
          phases[i] = Math.random() * Math.PI * 2;

          const t = i / TOTAL_PARTICLES;
          const angle = t * Math.PI * 10 + (Math.random() - 0.5) * 0.5;
          const radius = 32 + 95 * Math.pow(Math.random(), 0.65);
          vortexPos[i3] = Math.cos(angle) * radius * 1.45;
          vortexPos[i3 + 1] = Math.sin(angle * 0.7) * 42 + (Math.random() - 0.5) * 26;
          vortexPos[i3 + 2] = Math.sin(angle) * radius * 0.55;

          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const burstR = 95 + Math.random() * 145;
          scatterPos[i3] = burstR * Math.sin(phi) * Math.cos(theta) * 1.35;
          scatterPos[i3 + 1] = burstR * Math.sin(phi) * Math.sin(theta) * 0.68;
          scatterPos[i3 + 2] = burstR * Math.cos(phi) * 0.75;

          if (i < TEXT_COUNT) {
            const gp = glyphPts[i % glyphLen];
            targetPos[i3] = gp.x + (Math.random() - 0.5) * 0.4;
            targetPos[i3 + 1] = gp.y + (Math.random() - 0.5) * 0.4;
            targetPos[i3 + 2] = (Math.random() - 0.5) * 7.5;

            const nx = Math.max(0, Math.min(1, (gp.x + worldWordWidth / 2) / worldWordWidth));
            const whiteRatio = isMobile ? 0.24 : 0.46;
            if (Math.random() < whiteRatio) {
              // Trên mobile tăng nhẹ ánh xanh băng dịu mắt để chữ sáng rõ mà không lóa OLED
              if (isMobile) {
                colors[i3] = 0.84; colors[i3 + 1] = 0.93; colors[i3 + 2] = 0.99;
              } else {
                colors[i3] = 0.97; colors[i3 + 1] = 0.99; colors[i3 + 2] = 1.0;
              }
            } else {
              // Cyan (#49B9D5) -> Blue (#2877C7)
              const toneScale = isMobile ? 0.88 : 1.05;
              colors[i3] = Math.min(1.0, (0.286 + (0.157 - 0.286) * nx * 0.65) * toneScale);
              colors[i3 + 1] = Math.min(1.0, (0.725 + (0.467 - 0.725) * nx * 0.65) * toneScale);
              colors[i3 + 2] = Math.min(1.0, (0.835 + (0.78 - 0.835) * nx * 0.65) * toneScale);
            }
          } else {
            const ringAngle = Math.random() * Math.PI * 2;
            const ringRx = worldWordWidth * (0.42 + Math.random() * 0.34);
            const ringRy = 24 + Math.random() * 40;
            targetPos[i3] = Math.cos(ringAngle) * ringRx;
            targetPos[i3 + 1] = Math.sin(ringAngle) * ringRy;
            targetPos[i3 + 2] = (Math.random() - 0.5) * 65;
            colors[i3] = 0.22; colors[i3 + 1] = 0.62; colors[i3 + 2] = 0.82;
          }

          currentPos[i3] = vortexPos[i3];
          currentPos[i3 + 1] = vortexPos[i3 + 1];
          currentPos[i3 + 2] = vortexPos[i3 + 2];
        }
      }

      const animState = { scatterMix: 0, convergeMix: 0, introRotationY: 0.6, glowPulse: 0 };
      if (gsap) {
        const tl = gsap.timeline();
        tl.to(animState, { scatterMix: 1, introRotationY: 0.25, duration: 0.75, ease: "power2.out" })
          .to(animState, { convergeMix: 1, introRotationY: 0, duration: 1.75, ease: "power3.inOut" }, "-=0.1")
          .call(() => {
            stage.classList.add("converged-glow");
          })
          .to(animState, { glowPulse: 1, duration: 0.45, ease: "power2.out" }, "-=0.2")
          .to(animState, { glowPulse: 0.6, duration: 0.85, ease: "sine.inOut" })
          .call(() => {
            setTimeout(dismissSplash, 1450);
          });
      } else {
        setTimeout(() => {
          animState.scatterMix = 1;
        }, 600);
        setTimeout(() => {
          animState.convergeMix = 1;
          animState.introRotationY = 0;
          animState.glowPulse = 0.85;
          stage.classList.add("converged-glow");
        }, 1500);
        setTimeout(dismissSplash, 5000);
      }

      let targetMouseX = 0;
      let targetMouseY = 0;
      let smoothMouseX = 0;
      let smoothMouseY = 0;
      stage.addEventListener(
        "pointermove",
        e => {
          targetMouseX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
          targetMouseY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
        },
        { passive: true }
      );

      if (renderer) {
        // Nhánh WebGL Three.js chính thức
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(42, window.innerWidth / Math.max(1, window.innerHeight), 1, 1200);
        camera.position.set(0, 0, 235);
        const rootGroup = new THREE.Group();
        scene.add(rootGroup);

        const visibleHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
        const visibleWidth = visibleHeight * camera.aspect;
        buildParticleArrays(Math.min(265, Math.max(48, visibleWidth * (isMobile ? 0.84 : 0.72))));
        renderer.setSize(window.innerWidth, window.innerHeight, false);

        const geometry = new THREE.BufferGeometry();
        const posAttr = new THREE.BufferAttribute(currentPos, 3);
        posAttr.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute("position", posAttr);
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

        const spriteTex = createGlowSpriteTexture(THREE);
        const material = new THREE.PointsMaterial({
          size: isMobile ? 2.15 : 3.25,
          map: spriteTex,
          vertexColors: true,
          transparent: true,
          opacity: isMobile ? 0.78 : 0.95,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        });
        rootGroup.add(new THREE.Points(geometry, material));

        const onSplashResize = () => {
          if (!isSplashActive || !renderer) return;
          const nw = Math.max(1, window.innerWidth);
          const nh = Math.max(1, window.innerHeight);
          camera.aspect = nw / nh;
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh, false);
        };
        window.addEventListener("resize", onSplashResize, { passive: true });

        cleanupWebGLResources = () => {
          window.removeEventListener("resize", onSplashResize);
          try {
            geometry.dispose();
            spriteTex.dispose();
            material.dispose();
            renderer.dispose();
          } catch (_) {}
          renderer = null;
        };

        const startTime = performance.now();
        function tickThree(now) {
          if (!isSplashActive) return;
          requestAnimationFrame(tickThree);
          const elapsed = (now - startTime) * 0.001;
          smoothMouseX += (targetMouseX - smoothMouseX) * 0.07;
          smoothMouseY += (targetMouseY - smoothMouseY) * 0.07;

          const sMix = animState.scatterMix;
          const cMix = animState.convergeMix;
          const arr = posAttr.array;
          const cosV = Math.cos(elapsed * 0.6);
          const sinV = Math.sin(elapsed * 0.6);

          for (let i = 0; i < TOTAL_PARTICLES; i++) {
            const i3 = i * 3;
            const ph = phases[i];
            const vx0 = vortexPos[i3];
            const vz0 = vortexPos[i3 + 2];
            const vx = vx0 * cosV - vz0 * sinV;
            const vz = vx0 * sinV + vz0 * cosV;

            const midX = vx + (scatterPos[i3] - vx) * sMix;
            const midY = vortexPos[i3 + 1] + (scatterPos[i3 + 1] - vortexPos[i3 + 1]) * sMix;
            const midZ = vz + (scatterPos[i3 + 2] - vz) * sMix;

            let tx = targetPos[i3];
            let ty = targetPos[i3 + 1];
            let tz = targetPos[i3 + 2];
            if (i < TEXT_COUNT) {
              ty += Math.sin(elapsed * 2.0 + tx * 0.045 + ph) * 0.55;
            }
            arr[i3] = midX + (tx - midX) * cMix;
            arr[i3 + 1] = midY + (ty - midY) * cMix;
            arr[i3 + 2] = midZ + (tz - midZ) * cMix;
          }
          posAttr.needsUpdate = true;

          const baseSize = isMobile ? 2.15 : 3.25;
          const pulseAmp = isMobile ? 0.65 : 1.45;
          const glowBoost = animState.glowPulse * (pulseAmp + (isMobile ? 0.2 : 0.42) * Math.sin(elapsed * 4.5));
          material.size = baseSize + glowBoost;
          material.opacity = isMobile
            ? Math.min(0.86, 0.72 + animState.glowPulse * 0.14)
            : Math.min(1.0, 0.88 + animState.glowPulse * 0.12);

          rootGroup.rotation.y = animState.introRotationY + Math.sin(elapsed * 0.4) * 0.12 + smoothMouseX * 0.16;
          rootGroup.rotation.x = Math.cos(elapsed * 0.3) * 0.04 - smoothMouseY * 0.1;
          rootGroup.position.x = smoothMouseX * -5;
          rootGroup.position.y = smoothMouseY * 3;
          renderer.render(scene, camera);
        }
        requestAnimationFrame(tickThree);
      } else {
        // Nhánh dự phòng thuần HTML5 Canvas 2D chiếu 3D (chạy 100% không phụ thuộc CDN)
        const ctx2d = canvas.getContext("2d");
        const w = (canvas.width = window.innerWidth);
        const h = (canvas.height = window.innerHeight);
        buildParticleArrays(Math.min(250, Math.max(48, (w / Math.max(1, h)) * 115)));

        const startTime = performance.now();
        function tick2d(now) {
          if (!isSplashActive || !ctx2d) return;
          requestAnimationFrame(tick2d);
          const elapsed = (now - startTime) * 0.001;
          ctx2d.clearRect(0, 0, w, h);

          const sMix = animState.scatterMix;
          const cMix = animState.convergeMix;
          const fov = 240;
          const scaleFactor = Math.min(w, h) * 0.0038;

          for (let i = 0; i < TOTAL_PARTICLES; i += 2) {
            const i3 = i * 3;
            const midX = vortexPos[i3] + (scatterPos[i3] - vortexPos[i3]) * sMix;
            const midY = vortexPos[i3 + 1] + (scatterPos[i3 + 1] - vortexPos[i3 + 1]) * sMix;
            const midZ = vortexPos[i3 + 2] + (scatterPos[i3 + 2] - vortexPos[i3 + 2]) * sMix;

            const x = midX + (targetPos[i3] - midX) * cMix;
            const y = midY + (targetPos[i3 + 1] - midY) * cMix;
            const z = midZ + (targetPos[i3 + 2] - midZ) * cMix;

            const perspective = fov / Math.max(40, fov - z);
            const sx = w / 2 + x * scaleFactor * perspective;
            const sy = h / 2 - y * scaleFactor * perspective;
            const r = Math.max(1, (1.8 + animState.glowPulse * 0.9) * perspective);
            const cr = Math.min(255, Math.round((colors[i3] + animState.glowPulse * 0.22) * 255));
            const cg = Math.min(255, Math.round((colors[i3 + 1] + animState.glowPulse * 0.2) * 255));
            const cb = Math.min(255, Math.round((colors[i3 + 2] + animState.glowPulse * 0.15) * 255));
            ctx2d.fillStyle = `rgba(${cr},${cg},${cb},${Math.min(1, 0.82 + animState.glowPulse * 0.18)})`;
            ctx2d.fillRect(sx, sy, r, r);
          }
        }
        requestAnimationFrame(tick2d);
      }
    }

    // ==================== LENIS SMOOTH SCROLL + GSAP SCROLLTRIGGER TRÊN TRANG CHỦ ====================
    // Chỉ bật Lenis trên thiết bị dùng chuột; màn hình cảm ứng (mobile/tablet) dùng cuộn tự nhiên của trình duyệt để không bao giờ bị kẹt cuộn dọc!
    const isTouchDevice =
      window.matchMedia("(pointer: coarse)").matches ||
      "ontouchstart" in window ||
      (navigator.maxTouchPoints || 0) > 0;

    if (Lenis && !isTouchDevice && !prefersReducedMotion) {
      try {
        lenis = new Lenis({
          duration: 1.0,
          smoothWheel: true,
          wheelMultiplier: 1.0
        });
        if (gsap && ScrollTrigger && !prefersReducedMotion) {
          gsap.registerPlugin(ScrollTrigger);
          lenis.on("scroll", ScrollTrigger.update);
        }
      } catch (_) {
        lenis = null;
      }
    } else if (gsap && ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);
    }

    if (gsap && ScrollTrigger && !prefersReducedMotion) {
      const revealGroups = [
        ".benefit-card-modern",
        ".feature-card-modern",
        "#domainsGrid .domain-card",
        ".step-card-modern"
      ];
      const revealGroupItems = items => {
        gsap.killTweensOf(items);
        gsap.to(items, {
          y: 0,
          opacity: 1,
          duration: 0.35,
          stagger: 0.04,
          ease: "power2.out",
          clearProps: "transform,opacity"
        });
      };
      revealGroups.forEach(selector => {
        const items = document.querySelectorAll(selector);
        if (!items.length) return;
        gsap.fromTo(
          items,
          { y: 22, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.55,
            stagger: 0.06,
            ease: "power2.out",
            immediateRender: false,
            clearProps: "transform,opacity",
            scrollTrigger: {
              trigger: items[0],
              start: "top 95%",
              once: true,
              onEnter: () => revealGroupItems(items),
              onEnterBack: () => revealGroupItems(items)
            }
          }
        );
      });

      // An toàn tuyệt đối khi nhảy anchor link (#aboutSection, #featuresSection, #howItWorksSection):
      // Không bao giờ để section kẹt opacity: 0
      const forceRevealVisibleSections = () => {
        try { ScrollTrigger.refresh(); } catch (_) {}
        revealGroups.forEach(selector => {
          const items = document.querySelectorAll(selector);
          if (!items.length) return;
          const rect = items[0].getBoundingClientRect();
          if (rect.top < window.innerHeight * 1.15) {
            revealGroupItems(items);
          }
        });
      };
      window.addEventListener("hashchange", () => setTimeout(forceRevealVisibleSections, 180), { passive: true });
      document.querySelectorAll('a[href^="#"]').forEach(link => {
        link.addEventListener("click", () => {
          setTimeout(forceRevealVisibleSections, 350);
          setTimeout(forceRevealVisibleSections, 850);
        }, { passive: true });
      });
    }

    const observer = new MutationObserver(syncLenisState);
    if (viewHome) observer.observe(viewHome, { attributes: true, attributeFilter: ["class"] });
    document.querySelectorAll(".modal-overlay").forEach(m => {
      m.setAttribute("data-lenis-prevent", "true");
      observer.observe(m, { attributes: true, attributeFilter: ["class"] });
    });
    syncLenisState();

    if (lenis) {
      function rafLenis(time) {
        if (lenis && !isSplashActive) lenis.raf(time);
        requestAnimationFrame(rafLenis);
      }
      requestAnimationFrame(rafLenis);
    }
  }

  if (document.readyState === "complete") {
    initDataFlowSplash();
  } else {
    window.addEventListener("load", initDataFlowSplash, { once: true });
  }
})();
