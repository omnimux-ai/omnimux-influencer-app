(function () {
  var COPY = {
    en: {
      htmlLang: 'en',
      title: 'MuseHer | AI Portrait and Video Studio for Female Creators',
      toggleLabel: '中文版',
      brandName: 'MuseHer',
      brandSub: 'by OmniMux',
      navLooks: 'Looks',
      navWorkflows: 'Workflows',
      navDesktop: 'Desktop',
      footerDesktop: 'OmniMux Desktop',
      navSupport: 'Support',
      heroEyebrow: 'Global Mobile Studio by OmniMux',
      heroTitle: 'AI Portrait and Video Studio for Female Creators',
      heroLead: 'MuseHer helps female creators, livestreamers, and beauty and fashion teams build consistent portrait personas, remake trending dances, and export crisp vertical videos in minutes.',
      ctaPrimary: 'Join iOS Beta on TestFlight',
      ctaSecondary: 'Explore OmniMux Desktop',
      looksTitle: 'One creator photo, endless campaign looks',
      looksLead: 'Keep one approved female creator identity consistent across daily feeds, seasonal launches, and livestream cover shoots.',
      baseCaption: 'Studio base portrait',
      lookCafe: 'Cafe Film',
      lookVelvet: 'Velvet Evening',
      lookStreet: 'Street Editorial',
      lookStage: 'Stage Performance',
      wfTitle: 'Built for daily creator publishing',
      wfLead: 'Shoot once, refresh looks and trending choreography rapidly, and keep every vertical asset crisp for daily feeds.',
      card1Title: 'Consistent Creator Personas',
      card1Body: 'Build reusable portrait profiles from a single consented photo with curated makeup, hair, wardrobe, and multi-view sheets for female talent.',
      card2Title: 'Trending Motion Remake',
      card2Body: 'Pick a trending clip or import a reference video to transfer pacing and dance motion onto your approved creator look.',
      card3Title: 'HD Vertical Upscale',
      card3Body: 'Restore soft selfies and low-resolution 9:16 drafts into sharp uploads ready for short video feeds, product promos, and livestream teasers.',
      matrixTitle: 'Need batch desktop workflows for your team?',
      matrixBody: 'Use OmniMux Desktop for local folders, visual workflow canvases, reusable cloud character libraries, and multi-model campaign pipelines.',
      matrixCta: 'Visit omnimux.ai',
      betaTitle: 'App Store availability',
      betaBody: 'Public iOS testing is open now on Apple TestFlight ahead of full App Store release. Install TestFlight on iPhone and join using our invite link, or visit Support for team onboarding help.',
      betaLink: 'Open TestFlight invite',
      safetyTitle: 'Consent and safety first',
      safetyBody: 'MuseHer requires adults to use only their own photos or portraits with explicit written consent. Temporary uploads expire automatically after 72 hours, and every template and generated output supports in-app reporting.',
      footerBrand: 'MuseHer by OmniMux',
      footerPrivacy: 'Privacy Policy',
      footerTerms: 'Terms of Use',
      footerDelete: 'Delete Account'
    },
    zh: {
      htmlLang: 'zh-CN',
      title: '创造她（MuseHer）| 面向女性创作者的 AI 造型与视频工作室',
      toggleLabel: 'English',
      brandName: '创造她',
      brandSub: 'OmniMux 旗下',
      navLooks: '妆造预览',
      navWorkflows: '创作工作流',
      navDesktop: '桌面端',
      footerDesktop: 'OmniMux 桌面端',
      navSupport: '帮助支持',
      heroEyebrow: 'OmniMux 旗下独立移动端',
      heroTitle: '面向女性创作者的 AI 造型与视频工作室',
      heroLead: '专注女性创作者、女主播与美妆穿搭团队，上传一张授权照片即可构建稳定人设、复刻热门舞姿并导出高清竖屏成片，加速日常开播与内容交付。',
      ctaPrimary: '通过 TestFlight 加入 iOS 公测',
      ctaSecondary: '前往 OmniMux 桌面端',
      looksTitle: '一张基准照，延展多套视觉妆造',
      looksLead: '保持同一位授权女性创作者的面容与气质一致，快速覆盖日常更新、节日活动与直播间封面拍摄。',
      baseCaption: '原始基准人像',
      lookCafe: '胶片咖啡',
      lookVelvet: '丝绒晚宴',
      lookStreet: '质感街拍',
      lookStage: '舞台演绎',
      wfTitle: '为女性创作者日常出片打造',
      wfLead: '减少反复搭景与模特档期成本，快速完成风格妆造、热门动作复刻与高清竖屏输出。',
      card1Title: '稳定女性创作者人设档案',
      card1Body: '基于本人授权照片统一生成妆容、发型、穿搭与多角度视图，方便创作者与团队长期复用统一形象。',
      card2Title: '热门动作快速复刻',
      card2Body: '选择热门模板或导入参考视频，将镜头节奏与动作迁移至授权女性形象。',
      card3Title: '9:16 竖屏高清画质增强',
      card3Body: '提升手机直拍与低清草稿的细节清晰度，适配短视频信息流、产品种草与直播预热封面。',
      matrixTitle: '需要桌面端批量生产与团队画布协作？',
      matrixBody: '搭配 OmniMux 桌面端管理本地素材目录、可视化节点画布与云端资产库，打通多账号批量交付链路。',
      matrixCta: '访问 omnimux.ai',
      betaTitle: 'iOS 公测入口',
      betaBody: '当前已开放 Apple TestFlight 公开测试。在 iPhone 安装 TestFlight 后打开邀请链接即可体验，如需协助请联系帮助支持页面。',
      betaLink: '打开 TestFlight 邀请链接',
      safetyTitle: '肖像授权与安全保障',
      safetyBody: '仅允许成年人使用本人照片或已获明确书面授权的人像素材。临时上传文件 72 小时后自动清理，所有模板与生成内容均支持应用内举报。',
      footerBrand: '创造她（MuseHer）by OmniMux',
      footerPrivacy: '隐私政策',
      footerTerms: '服务条款',
      footerDelete: '账号注销'
    }
  };

  var STORAGE_KEY = 'museher_landing_lang';
  var LEGACY_STORAGE_KEY = 'starmiro_landing_lang';
  var currentLang = 'en';
  var currentLookKey = 'lookCafe';

  function detectInitialLang() {
    try {
      var params = new URLSearchParams(window.location.search);
      var q = (params.get('lang') || '').toLowerCase();
      if (q === 'zh' || q === 'zh-cn') return 'zh';
      if (q === 'en') return 'en';
      var saved = window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (saved === 'zh' || saved === 'en') return saved;
    } catch (_err) {
      // ignore storage/query access errors
    }
    return 'en';
  }

  function applyLang(lang) {
    var dict = COPY[lang] || COPY.en;
    currentLang = lang === 'zh' ? 'zh' : 'en';
    document.documentElement.lang = dict.htmlLang;
    document.title = dict.title;

    var nodes = document.querySelectorAll('[data-i18n]');
    nodes.forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      if (key && Object.prototype.hasOwnProperty.call(dict, key)) {
        el.textContent = dict[key];
      }
    });

    var captionEl = document.getElementById('previewResultCaption');
    if (captionEl && dict[currentLookKey]) {
      captionEl.textContent = dict[currentLookKey];
    }
    var previewImgEl = document.getElementById('previewResultImg');
    if (previewImgEl && dict[currentLookKey]) {
      previewImgEl.alt = dict[currentLookKey];
    }

    var toggle = document.getElementById('langToggle');
    if (toggle) {
      toggle.textContent = dict.toggleLabel;
      toggle.setAttribute('aria-pressed', currentLang === 'zh' ? 'true' : 'false');
    }
  }

  var toggleBtn = document.getElementById('langToggle');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      var next = currentLang === 'en' ? 'zh' : 'en';
      applyLang(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch (_err) {
        // ignore storage errors
      }
    });
  }

  var resultImg = document.getElementById('previewResultImg');
  var resultCaption = document.getElementById('previewResultCaption');
  var styleBtns = document.querySelectorAll('.style-option[data-src]');
  var swapTimer = null;
  styleBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var nextSrc = btn.getAttribute('data-src');
      var nextKey = btn.getAttribute('data-key');
      if (!nextSrc || btn.getAttribute('aria-selected') === 'true') return;
      styleBtns.forEach(function (other) {
        other.setAttribute('aria-selected', other === btn ? 'true' : 'false');
      });
      if (nextKey) currentLookKey = nextKey;
      if (swapTimer !== null) {
        window.clearTimeout(swapTimer);
        swapTimer = null;
      }
      if (resultImg) {
        resultImg.classList.add('is-swapping');
        swapTimer = window.setTimeout(function () {
          swapTimer = null;
          var dict = COPY[currentLang] || COPY.en;
          resultImg.src = nextSrc;
          resultImg.alt = (currentLookKey && dict[currentLookKey]) ? dict[currentLookKey] : '';
          if (resultCaption && currentLookKey && dict[currentLookKey]) {
            resultCaption.textContent = dict[currentLookKey];
          }
          resultImg.classList.remove('is-swapping');
        }, 140);
      }
    });
  });

  applyLang(detectInitialLang());
})();
