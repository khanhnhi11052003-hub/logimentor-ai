/**
 * hero-particles.js — Ý tưởng chủ đạo: "Dòng chảy dữ liệu" (Data Flow)
 * - Three.js: 10.000 hạt (particles) 3D xoay chậm -> tách ra -> hội tụ về trung tâm xếp thành chữ "LOGIMENTOR" + parallax nhẹ.
 * - GSAP + ScrollTrigger: Chuyển cảnh mượt từ khối hạt 3D xuống các khu vực tính năng & 6 chuyên ngành Logistics.
 * - Lenis: Cuộn trang mượt mà trên Trang chủ (#view-home), tự động nhường quyền cuộn gốc & giải phóng GPU khi vào Phòng phỏng vấn / Modal.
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
    grad.addColorStop(0.28, "rgba(180, 242, 255, 0.88)");
    grad.addColorStop(0.62, "rgba(73, 185, 213, 0.34)");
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

    // Quét lưới điểm ảnh chữ LOGIMENTOR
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

    // Xáo trộn đều (Fisher-Yates) để hạt phân bổ đồng đều trên cả 10 chữ cái L-O-G-I-M-E-N-T-O-R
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

  function initDataFlowHero() {
    const stage = document.getElementById("heroParticleStage");
    const canvas = document.getElementById("heroParticleCanvas");
    const viewHome = document.getElementById("view-home");
    const replayBtn = document.getElementById("btnReplayParticles");

    if (!stage || !canvas) return;

    const THREE = window.THREE;
    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    const Lenis = window.Lenis;

    if (!THREE) {
      stage.classList.add("webgl-fallback");
      return;
    }

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance"
      });
    } catch (_) {
      stage.classList.add("webgl-fallback");
      return;
    }

    const isMobile = window.innerWidth < 680;
    const TOTAL_PARTICLES = isMobile ? 5500 : 10000;
    const TEXT_RATIO = 0.8;
    const TEXT_COUNT = Math.floor(TOTAL_PARTICLES * TEXT_RATIO);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 1, 1200);
    camera.position.set(0, 0, 235);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Mảng tọa độ 3 trạng thái: (1) Dòng xoáy xoay chậm -> (2) Tách bung ra -> (3) Hội tụ thành chữ "LOGIMENTOR" ở trung tâm
    const vortexPos = new Float32Array(TOTAL_PARTICLES * 3);
    const scatterPos = new Float32Array(TOTAL_PARTICLES * 3);
    const targetPos = new Float32Array(TOTAL_PARTICLES * 3);
    const currentPos = new Float32Array(TOTAL_PARTICLES * 3);
    const colors = new Float32Array(TOTAL_PARTICLES * 3);
    const phases = new Float32Array(TOTAL_PARTICLES);

    // Bảng màu thương hiệu: Trắng băng (#F2F6FC), Cyan sáng (#49B9D5), Dương điện (#2877C7)
    const colWhite = new THREE.Color("#F2F6FC");
    const colCyan = new THREE.Color("#49B9D5");
    const colBlue = new THREE.Color("#2877C7");
    const tempCol = new THREE.Color();

    function rebuildTargetsForAspect(aspect) {
      // Độ rộng chữ LOGIMENTOR trong không gian 3D tự co giãn vừa đẹp theo khung hình máy tính / điện thoại
      const visibleHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
      const visibleWidth = visibleHeight * aspect;
      const worldWordWidth = Math.min(265, Math.max(105, visibleWidth * 0.78));
      const glyphPts = sampleTextCoordinates("LOGIMENTOR", worldWordWidth);
      const glyphLen = Math.max(1, glyphPts.length);

      for (let i = 0; i < TOTAL_PARTICLES; i++) {
        const i3 = i * 3;
        phases[i] = Math.random() * Math.PI * 2;

        // 1. Trạng thái đầu: Dòng chảy dữ liệu hình xoắn ốc / dải băng đang xoay chậm
        const t = i / TOTAL_PARTICLES;
        const angle = t * Math.PI * 10 + (Math.random() - 0.5) * 0.5;
        const radius = 32 + 95 * Math.pow(Math.random(), 0.65);
        vortexPos[i3] = Math.cos(angle) * radius * 1.45;
        vortexPos[i3 + 1] = Math.sin(angle * 0.7) * 42 + (Math.random() - 0.5) * 26;
        vortexPos[i3 + 2] = Math.sin(angle) * radius * 0.55;

        // 2. Trạng thái tách ra (Scatter burst 3D)
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const burstR = 95 + Math.random() * 145;
        scatterPos[i3] = burstR * Math.sin(phi) * Math.cos(theta) * 1.35;
        scatterPos[i3 + 1] = burstR * Math.sin(phi) * Math.sin(theta) * 0.68;
        scatterPos[i3 + 2] = burstR * Math.cos(phi) * 0.75;

        // 3. Trạng thái hội tụ trung tâm: 80% xếp thành chữ "LOGIMENTOR" có chiều sâu 3D, 20% tạo dòng dữ liệu chảy quanh tâm
        if (i < TEXT_COUNT) {
          const gp = glyphPts[i % glyphLen];
          const jitter = 0.42;
          targetPos[i3] = gp.x + (Math.random() - 0.5) * jitter;
          targetPos[i3 + 1] = gp.y + (Math.random() - 0.5) * jitter;
          targetPos[i3 + 2] = (Math.random() - 0.5) * 7.5; // Độ dày khối chữ 3D khi xoay

          // Phối màu chuyển sắc dọc theo chiều ngang dòng chữ LOGIMENTOR
          const nx = Math.max(0, Math.min(1, (gp.x + worldWordWidth / 2) / worldWordWidth));
          if (Math.random() < 0.42) {
            tempCol.copy(colWhite);
          } else {
            tempCol.copy(colCyan).lerp(colBlue, nx * 0.65);
          }
        } else {
          // Dòng chảy dữ liệu vệ tinh hội tụ nhẹ quanh tâm chữ
          const ringAngle = Math.random() * Math.PI * 2;
          const ringRx = worldWordWidth * (0.42 + Math.random() * 0.34);
          const ringRy = 24 + Math.random() * 38;
          targetPos[i3] = Math.cos(ringAngle) * ringRx;
          targetPos[i3 + 1] = Math.sin(ringAngle) * ringRy;
          targetPos[i3 + 2] = (Math.random() - 0.5) * 65;
          tempCol.copy(colBlue).lerp(colCyan, Math.random() * 0.8);
        }

        colors[i3] = tempCol.r;
        colors[i3 + 1] = tempCol.g;
        colors[i3 + 2] = tempCol.b;

        currentPos[i3] = vortexPos[i3];
        currentPos[i3 + 1] = vortexPos[i3 + 1];
        currentPos[i3 + 2] = vortexPos[i3 + 2];
      }
    }

    const rect0 = stage.getBoundingClientRect();
    const initW = Math.max(300, rect0.width || window.innerWidth);
    const initH = Math.max(200, rect0.height || 360);
    camera.aspect = initW / initH;
    camera.updateProjectionMatrix();
    renderer.setSize(initW, initH, false);
    rebuildTargetsForAspect(camera.aspect);

    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(currentPos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", posAttr);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const spriteTex = createGlowSpriteTexture(THREE);
    const material = new THREE.PointsMaterial({
      size: isMobile ? 2.65 : 2.95,
      map: spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const particleCloud = new THREE.Points(geometry, material);
    rootGroup.add(particleCloud);

    // Biến điều khiển tiến trình biến hình (0: Vortex xoay chậm -> Tách ra -> 1: Hội tụ chữ LOGIMENTOR)
    const animState = {
      scatterMix: 0,
      convergeMix: 0,
      scrollDispersion: 0,
      introRotationY: 0.55
    };

    let introTimeline = null;
    function playConvergenceSequence() {
      if (gsap) {
        if (introTimeline) introTimeline.kill();
        animState.scatterMix = 0;
        animState.convergeMix = 0;
        animState.introRotationY = 0.65;

        introTimeline = gsap.timeline();
        // Pha 1: Xoay chậm rồi tách bung các hạt dữ liệu ra không gian 3D
        introTimeline
          .to(animState, {
            scatterMix: 1,
            introRotationY: 0.25,
            duration: 0.72,
            ease: "power2.out"
          })
          // Pha 2: Các hạt dồn về vị trí trung tâm và xếp khít thành chữ "LOGIMENTOR"
          .to(
            animState,
            {
              convergeMix: 1,
              introRotationY: 0,
              duration: 1.85,
              ease: "power3.inOut"
            },
            "-=0.12"
          );
      } else {
        animState.scatterMix = 1;
        animState.convergeMix = 1;
        animState.introRotationY = 0;
      }
    }

    playConvergenceSequence();
    if (replayBtn) {
      replayBtn.addEventListener("click", () => {
        playConvergenceSequence();
      });
    }

    // Parallax nhẹ theo chuột / chạm (dồn trọng tâm mượt mà về giữa)
    let targetMouseX = 0;
    let targetMouseY = 0;
    let smoothMouseX = 0;
    let smoothMouseY = 0;

    stage.addEventListener(
      "pointermove",
      e => {
        const r = stage.getBoundingClientRect();
        if (!r.width || !r.height) return;
        targetMouseX = ((e.clientX - r.left) / r.width - 0.5) * 2;
        targetMouseY = ((e.clientY - r.top) / r.height - 0.5) * 2;
      },
      { passive: true }
    );

    stage.addEventListener(
      "pointerleave",
      () => {
        targetMouseX = 0;
        targetMouseY = 0;
      },
      { passive: true }
    );

    // Resize mượt khi xoay màn hình / thu phóng cửa sổ
    let resizeTimer = null;
    window.addEventListener(
      "resize",
      () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          const r = stage.getBoundingClientRect();
          if (!r.width || !r.height) return;
          camera.aspect = r.width / r.height;
          camera.updateProjectionMatrix();
          renderer.setSize(r.width, r.height, false);
          rebuildTargetsForAspect(camera.aspect);
          geometry.attributes.color.needsUpdate = true;
        }, 140);
      },
      { passive: true }
    );

    // ==================== LENIS SMOOTH SCROLL + GSAP SCROLLTRIGGER ====================
    let lenis = null;
    if (Lenis) {
      try {
        lenis = new Lenis({
          duration: 1.05,
          smoothWheel: true,
          wheelMultiplier: 1.0,
          touchMultiplier: 1.5
        });
        if (gsap && ScrollTrigger) {
          gsap.registerPlugin(ScrollTrigger);
          lenis.on("scroll", ScrollTrigger.update);
        }
      } catch (_) {
        lenis = null;
      }
    } else if (gsap && ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);
    }

    if (gsap && ScrollTrigger) {
      // Khi cuộn từ Hero xuống trang chủ: dòng hạt parallax nhẹ và lan tỏa dẫn mắt xuống nội dung
      gsap.to(animState, {
        scrollDispersion: 1,
        ease: "none",
        scrollTrigger: {
          trigger: stage,
          start: "top top",
          end: "bottom top",
          scrub: 0.65
        }
      });

      // Hiệu ứng xuất hiện mượt khi cuộn qua các khối tính năng & 6 chuyên ngành Logistics
      const revealGroups = [
        ".benefit-card-modern",
        ".feature-card-modern",
        "#domainsGrid .domain-card",
        ".step-card-modern"
      ];
      revealGroups.forEach(selector => {
        const items = document.querySelectorAll(selector);
        if (!items.length) return;
        gsap.from(items, {
          y: 26,
          opacity: 0,
          duration: 0.65,
          stagger: 0.08,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: items[0],
            start: "top 88%",
            once: true
          }
        });
      });
    }

    // Tự động tạm dừng WebGL & Lenis khi sinh viên vào Phòng phỏng vấn / Báo cáo / mở Modal
    let isHomeActive = true;
    function checkActiveEnvironment() {
      const homeVisible = viewHome ? viewHome.classList.contains("active-view") : true;
      const anyModalOpen = Boolean(document.querySelector(".modal-overlay.open"));
      isHomeActive = homeVisible;

      if (lenis) {
        if (homeVisible && !anyModalOpen) {
          lenis.start();
        } else {
          lenis.stop();
        }
      }
    }

    const observer = new MutationObserver(checkActiveEnvironment);
    if (viewHome) {
      observer.observe(viewHome, { attributes: true, attributeFilter: ["class"] });
    }
    document.querySelectorAll(".modal-overlay").forEach(m => {
      m.setAttribute("data-lenis-prevent", "true");
      observer.observe(m, { attributes: true, attributeFilter: ["class"] });
    });
    window.addEventListener("hashchange", () => {
      setTimeout(checkActiveEnvironment, 30);
    });
    checkActiveEnvironment();

    // ==================== VÒNG LẶP RENDER 60FPS ====================
    const startTime = performance.now();
    function tick(now) {
      requestAnimationFrame(tick);

      if (lenis && isHomeActive) {
        lenis.raf(now);
      }
      if (!isHomeActive) return;

      const elapsed = (now - startTime) * 0.001;
      smoothMouseX += (targetMouseX - smoothMouseX) * 0.06;
      smoothMouseY += (targetMouseY - smoothMouseY) * 0.06;

      const sMix = animState.scatterMix;
      const cMix = animState.convergeMix;
      const disp = animState.scrollDispersion * 0.28;

      const arr = posAttr.array;
      const cosV = Math.cos(elapsed * 0.55);
      const sinV = Math.sin(elapsed * 0.55);

      for (let i = 0; i < TOTAL_PARTICLES; i++) {
        const i3 = i * 3;
        const ph = phases[i];

        // Vòng xoáy ban đầu xoay chậm
        const vx0 = vortexPos[i3];
        const vy0 = vortexPos[i3 + 1];
        const vz0 = vortexPos[i3 + 2];
        const vx = vx0 * cosV - vz0 * sinV;
        const vz = vx0 * sinV + vz0 * cosV;

        // Nội suy: Vortex -> Scatter (Tách ra) -> Target ("LOGIMENTOR" ở trung tâm)
        const midX = vx + (scatterPos[i3] - vx) * sMix;
        const midY = vy0 + (scatterPos[i3 + 1] - vy0) * sMix;
        const midZ = vz + (scatterPos[i3 + 2] - vz) * sMix;

        let tx = targetPos[i3];
        let ty = targetPos[i3 + 1];
        let tz = targetPos[i3 + 2];

        if (i < TEXT_COUNT) {
          // Chuyển động sóng dữ liệu rất tinh tế trên bề mặt chữ LOGIMENTOR để chữ luôn sắc nét mà sống động
          ty += Math.sin(elapsed * 1.9 + tx * 0.045 + ph) * 0.55;
          tz += Math.cos(elapsed * 1.5 + tx * 0.04 + ph) * 0.85;
        } else {
          // Hạt dòng chảy vệ tinh dồn nhẹ vào trung tâm và xoay quanh khối chữ
          const pull = 0.86 + 0.14 * Math.sin(elapsed * 0.9 + ph);
          tx *= pull;
          ty *= pull;
          tz += Math.sin(elapsed * 1.1 + ph) * 6.0;
        }

        // Hiệu ứng lan nhẹ khi người dùng cuộn xuống phần dưới
        if (disp > 0.001) {
          tx *= 1 + disp * 0.35;
          ty += disp * 26;
          tz += disp * 35 * Math.sin(ph);
        }

        arr[i3] = midX + (tx - midX) * cMix;
        arr[i3 + 1] = midY + (ty - midY) * cMix;
        arr[i3 + 2] = midZ + (tz - midZ) * cMix;
      }

      posAttr.needsUpdate = true;

      // Xoay chậm 3D + Parallax nhẹ theo chuột dồn trọng tâm về chính giữa
      rootGroup.rotation.y =
        animState.introRotationY + Math.sin(elapsed * 0.38) * 0.14 + smoothMouseX * 0.18;
      rootGroup.rotation.x = Math.cos(elapsed * 0.28) * 0.05 - smoothMouseY * 0.11;
      rootGroup.position.x = smoothMouseX * -5.5;
      rootGroup.position.y = smoothMouseY * 3.5;

      renderer.render(scene, camera);
    }

    requestAnimationFrame(tick);
  }

  if (document.readyState === "complete") {
    initDataFlowHero();
  } else {
    window.addEventListener("load", initDataFlowHero, { once: true });
  }
})();
