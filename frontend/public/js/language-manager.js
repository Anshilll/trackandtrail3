// ========================================
// MULTILINGUAL LANGUAGE MANAGER
// Advanced i18n system with smooth transitions
// ========================================

class LanguageManager {
    constructor() {
        this.currentLanguage = 'en';
        this.translations = {};
        this.config = null;
        this.isLoading = false;
        this.observers = new Map();
        this.mutationObserver = null;
        this.dynamicElements = new Set();
        this.translationCache = new Map();
        this.globalEventListeners = new Map();
        
        this.init();
    }

    // ========================================
    // INITIALIZATION
    // ========================================

    async init() {
        try {
            // Load language configuration
            await this.loadConfig();
            
            // Get saved language or detect from browser
            const savedLanguage = localStorage.getItem('sttse-language') || 
                                 this.detectBrowserLanguage() || 
                                 this.config.defaultLanguage;
            
            // Load initial language
            await this.loadLanguage(savedLanguage);
            
            // Setup UI components
            this.setupLanguageSelector();
            this.setupEventListeners();
            this.setupMutationObserver();
            this.setupGlobalEventSystem();
            
            console.log('🌐 Language Manager initialized');
        } catch (error) {
            console.error('❌ Language Manager initialization failed:', error);
            // Fallback to English
            await this.loadLanguage('en');
        }
    }

    async loadConfig() {
        try {
            const response = await fetch('/js/languages/config.json');
            this.config = await response.json();
        } catch (error) {
            console.error('Failed to load language config:', error);
            // Fallback config
            this.config = {
                defaultLanguage: 'en',
                supportedLanguages: {
                    'en': { name: 'English', nativeName: 'English', file: 'en.json' },
                    'hi': { name: 'Hindi', nativeName: 'हिंदी', file: 'hi.json' }
                }
            };
        }
    }

    detectBrowserLanguage() {
        const browserLang = navigator.language || navigator.userLanguage;
        const langCode = browserLang.split('-')[0];
        
        // Check if we support this language
        if (this.config.supportedLanguages[langCode]) {
            return langCode;
        }
        
        return null;
    }

    // ========================================
    // LANGUAGE LOADING
    // ========================================

    async loadLanguage(langCode) {
        if (this.isLoading) return;
        
        this.isLoading = true;
        
        try {
            // Show loading indicator
            this.showLoadingIndicator();
            
            // Check if language is supported
            if (!this.config.supportedLanguages[langCode]) {
                throw new Error(`Unsupported language: ${langCode}`);
            }
            
            // Load translation file
            const langConfig = this.config.supportedLanguages[langCode];
            const response = await fetch(`/js/languages/${langConfig.file}`);
            
            if (!response.ok) {
                throw new Error(`Failed to load ${langConfig.file}`);
            }
            
            const translations = await response.json();
            
            // Store translations
            this.translations[langCode] = translations;
            this.currentLanguage = langCode;
            
            // Save to localStorage
            localStorage.setItem('sttse-language', langCode);
            // Also persist in a cookie for server-side awareness
            try {
                document.cookie = `lang=${langCode}; path=/; max-age=${60 * 60 * 24 * 365}`;
            } catch (e) {}
            
            // Apply translations with smooth transition
            await this.applyTranslations();
            
            // Update HTML lang attribute
            document.documentElement.lang = langCode;
            
            // Update direction for RTL languages
            const direction = langConfig.direction || 'ltr';
            document.documentElement.dir = direction;
            
            console.log(`🌐 Language switched to: ${langConfig.nativeName}`);
            
        } catch (error) {
            console.error('Failed to load language:', error);
            
            // Fallback to English if not already English
            if (langCode !== 'en') {
                await this.loadLanguage('en');
            }
        } finally {
            this.isLoading = false;
            this.hideLoadingIndicator();
        }
    }

    // ========================================
    // TRANSLATION APPLICATION
    // ========================================

    async applyTranslations() {
        const elements = document.querySelectorAll('[data-translate]');
        
        // Create fade out animation
        await this.fadeOutElements(elements);
        
        // Apply translations
        elements.forEach(element => {
            this.translateElement(element);
        });
        
        // Update language selector
        this.updateLanguageSelector();
        
        // Fade in with new content
        await this.fadeInElements(elements);
        
        // Trigger custom event
        this.dispatchLanguageChangeEvent();
    }

    translateElement(element) {
        const key = element.getAttribute('data-translate');
        if (!key) return;
        
        const translation = this.getTranslation(key);
        if (!translation) return;
        
        // Handle different element types
        if (element.tagName === 'INPUT' && element.type === 'submit') {
            element.value = translation;
        } else if (element.tagName === 'INPUT' && element.hasAttribute('placeholder')) {
            element.placeholder = translation;
        } else if (element.tagName === 'TEXTAREA' && element.hasAttribute('placeholder')) {
            element.placeholder = translation;
        } else if (element.tagName === 'SELECT') {
            // Handle select options
            const options = element.querySelectorAll('option[data-translate]');
            options.forEach(option => {
                const optionKey = option.getAttribute('data-translate');
                const optionTranslation = this.getTranslation(optionKey);
                if (optionTranslation) {
                    option.textContent = optionTranslation;
                }
            });
        } else {
            element.textContent = translation;
        }

        // Translate attributes if specified
        const attrMap = element.getAttribute('data-translate-attr');
        if (attrMap) {
            // Format example: title:tooltips.save,placeholder:form.email
            const pairs = attrMap.split(',');
            pairs.forEach(pair => {
                const [attr, k] = pair.split(':').map(s => s && s.trim());
                if (!attr || !k) return;
                const attrTranslation = this.getTranslation(k);
                if (attrTranslation) {
                    element.setAttribute(attr, attrTranslation);
                }
            });
        }
    }

    getTranslation(key) {
        const keys = key.split('.');

        // Try current language first
        let value = this.translations[this.currentLanguage];
        for (const part of keys) {
            if (value && typeof value === 'object' && part in value) {
                value = value[part];
            } else {
                value = null;
                break;
            }
        }

        if (value !== null && value !== undefined) {
            return value;
        }

        // Fallback to English if missing
        const ensureEnglishLoaded = async () => {
            if (!this.translations['en']) {
                try {
                    const enFile = this.config?.supportedLanguages?.en?.file || 'en.json';
                    const res = await fetch(`/js/languages/${enFile}`);
                    if (res.ok) {
                        this.translations['en'] = await res.json();
                    }
                } catch (e) {
                    // ignore network errors here; will simply return key
                }
            }
        };

        // If English not yet available, kick off a lazy load (non-blocking)
        // and attempt to resolve synchronously from cache if present.
        // This keeps UI snappy while progressively improving fallback.
        ensureEnglishLoaded();

        let fallback = this.translations['en'];
        for (const part of keys) {
            if (fallback && typeof fallback === 'object' && part in fallback) {
                fallback = fallback[part];
            } else {
                return null;
            }
        }

        return fallback;
    }

    // ========================================
    // SMOOTH ANIMATIONS
    // ========================================

    async fadeOutElements(elements) {
        return new Promise(resolve => {
            let completed = 0;
            const total = elements.length;
            
            if (total === 0) {
                resolve();
                return;
            }
            
            elements.forEach(element => {
                // Add morphing effect
                this.addTextMorphEffect(element, 'out');
                
                element.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
                element.style.opacity = '0';
                element.style.transform = 'translateY(-10px)';
                
                setTimeout(() => {
                    completed++;
                    if (completed === total) {
                        resolve();
                    }
                }, 300);
            });
        });
    }

    async fadeInElements(elements) {
        return new Promise(resolve => {
            let completed = 0;
            const total = elements.length;
            
            if (total === 0) {
                resolve();
                return;
            }
            
            elements.forEach((element, index) => {
                setTimeout(() => {
                    element.style.opacity = '1';
                    element.style.transform = 'translateY(0)';
                    
                    // Add morphing effect
                    this.addTextMorphEffect(element, 'in');
                    
                    setTimeout(() => {
                        element.style.transition = '';
                        completed++;
                        if (completed === total) {
                            resolve();
                        }
                    }, 300);
                }, index * 50); // Stagger animation
            });
        });
    }

    addTextMorphEffect(element, direction) {
        if (!element.textContent) return;
        
        const morphClass = direction === 'in' ? 'text-morph-in' : 'text-morph-out';
        element.classList.add(morphClass);
        
        setTimeout(() => {
            element.classList.remove(morphClass);
        }, 600);
    }

    // ========================================
    // UI COMPONENTS
    // ========================================

    setupLanguageSelector() {
        const langToggle = document.getElementById('langToggle');
        if (!langToggle) return;
        
        // Replace simple toggle with dropdown
        const dropdown = this.createLanguageDropdown();
        langToggle.parentNode.replaceChild(dropdown, langToggle);
    }

    createLanguageDropdown() {
        const dropdown = document.createElement('div');
        dropdown.className = 'dropdown';
        dropdown.id = 'languageDropdown';
        
        dropdown.innerHTML = `
            <button class="btn btn-sm dropdown-toggle" type="button" id="languageSelector" 
                    data-bs-toggle="dropdown" aria-expanded="false">
                <i class="fas fa-globe me-1"></i>
                <span id="currentLanguageText">English</span>
            </button>
            <ul class="dropdown-menu language-dropdown" aria-labelledby="languageSelector">
                ${this.generateLanguageOptions()}
            </ul>
        `;
        
        return dropdown;
    }

    generateLanguageOptions() {
        return Object.entries(this.config.supportedLanguages)
            .map(([code, lang]) => `
                <li>
                    <a class="dropdown-item language-option" href="#" data-lang="${code}">
                        <span class="language-flag">${lang.flag || '🌐'}</span>
                        <span class="language-name">${lang.nativeName}</span>
                        <small class="language-english">${lang.name}</small>
                    </a>
                </li>
            `).join('');
    }

    updateLanguageSelector() {
        const currentLangText = document.getElementById('currentLanguageText');
        if (currentLangText && this.config.supportedLanguages[this.currentLanguage]) {
            const langConfig = this.config.supportedLanguages[this.currentLanguage];
            currentLangText.textContent = langConfig.nativeName;
        }
        
        // Update active state
        document.querySelectorAll('.language-option').forEach(option => {
            option.classList.remove('active');
            if (option.getAttribute('data-lang') === this.currentLanguage) {
                option.classList.add('active');
            }
        });
    }

    // ========================================
    // EVENT HANDLING
    // ========================================

    setupEventListeners() {
        // Language selection
        document.addEventListener('click', (e) => {
            if (e.target.closest('.language-option')) {
                e.preventDefault();
                const langCode = e.target.closest('.language-option').getAttribute('data-lang');
                this.changeLanguage(langCode);
            }
        });
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            // Ctrl+Shift+L for language selector
            if (e.ctrlKey && e.shiftKey && e.key === 'L') {
                e.preventDefault();
                this.openLanguageSelector();
            }
        });
    }

    async changeLanguage(langCode) {
        if (langCode === this.currentLanguage || this.isLoading) return;
        
        // Add ripple effect to selector
        this.addRippleEffect();
        
        // Load new language
        await this.loadLanguage(langCode);
    }

    openLanguageSelector() {
        const selector = document.getElementById('languageSelector');
        if (selector) {
            selector.click();
        }
    }

    addRippleEffect() {
        const selector = document.getElementById('languageSelector');
        if (!selector) return;
        
        const ripple = document.createElement('span');
        ripple.className = 'language-ripple';
        selector.appendChild(ripple);
        
        setTimeout(() => {
            ripple.remove();
        }, 600);
    }

    // ========================================
    // LOADING INDICATORS
    // ========================================

    showLoadingIndicator() {
        const indicator = document.createElement('div');
        indicator.id = 'languageLoadingIndicator';
        indicator.className = 'language-loading-indicator';
        indicator.innerHTML = `
            <div class="loading-spinner"></div>
            <span>Loading language...</span>
        `;
        
        document.body.appendChild(indicator);
        
        // Fade in
        setTimeout(() => {
            indicator.classList.add('show');
        }, 10);
    }

    hideLoadingIndicator() {
        const indicator = document.getElementById('languageLoadingIndicator');
        if (indicator) {
            indicator.classList.remove('show');
            setTimeout(() => {
                indicator.remove();
            }, 300);
        }
    }

    // ========================================
    // MUTATION OBSERVER FOR DYNAMIC CONTENT
    // ========================================

    setupMutationObserver() {
        this.mutationObserver = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.type === 'childList') {
                    mutation.addedNodes.forEach((node) => {
                        if (node.nodeType === Node.ELEMENT_NODE) {
                            this.handleNewElement(node);
                        }
                    });
                }
            });
        });

        this.mutationObserver.observe(document.body, {
            childList: true,
            subtree: true
        });
    }

    handleNewElement(element) {
        // Check if element has data-translate attribute
        if (element.hasAttribute && element.hasAttribute('data-translate')) {
            this.translateElement(element);
            this.dynamicElements.add(element);
        }

        // Check all child elements
        const translatableElements = element.querySelectorAll ? 
            element.querySelectorAll('[data-translate]') : [];
        
        translatableElements.forEach(el => {
            this.translateElement(el);
            this.dynamicElements.add(el);
        });
    }

    // ========================================
    // GLOBAL EVENT SYSTEM
    // ========================================

    setupGlobalEventSystem() {
        // Listen for custom events that indicate new content
        const events = [
            'contentLoaded',
            'modalOpened',
            'dataLoaded',
            'dashboardUpdated',
            'guideLoaded',
            'adminDataUpdated'
        ];

        events.forEach(eventName => {
            const handler = () => {
                setTimeout(() => {
                    this.translateDynamicContent();
                }, 100);
            };
            
            document.addEventListener(eventName, handler);
            this.globalEventListeners.set(eventName, handler);
        });
    }

    translateDynamicContent() {
        const elements = document.querySelectorAll('[data-translate]');
        elements.forEach(element => {
            if (!this.dynamicElements.has(element)) {
                this.translateElement(element);
                this.dynamicElements.add(element);
            }
        });
    }

    // ========================================
    // DYNAMIC CONTENT TRANSLATOR
    // ========================================

    translateAPIResponse(data, translationKeys) {
        if (!data || typeof data !== 'object') return data;

        const translated = Array.isArray(data) ? [] : {};
        
        for (const key in data) {
            if (translationKeys[key]) {
                // This field should be translated
                const translationKey = translationKeys[key];
                const translation = this.getTranslation(translationKey);
                translated[key] = translation || data[key];
            } else if (typeof data[key] === 'object') {
                // Recursively translate nested objects
                translated[key] = this.translateAPIResponse(data[key], translationKeys);
            } else {
                // Keep original value
                translated[key] = data[key];
            }
        }

        return translated;
    }

    // ========================================
    // EVENTS & API
    // ========================================

    dispatchLanguageChangeEvent() {
        const event = new CustomEvent('languageChanged', {
            detail: {
                language: this.currentLanguage,
                translations: this.translations[this.currentLanguage]
            }
        });
        
        document.dispatchEvent(event);
        
        // Also trigger a custom event for dynamic content
        const dynamicEvent = new CustomEvent('languageChangedDynamic', {
            detail: {
                language: this.currentLanguage,
                translations: this.translations[this.currentLanguage]
            }
        });
        
        document.dispatchEvent(dynamicEvent);
    }

    // Public API methods
    getCurrentLanguage() {
        return this.currentLanguage;
    }

    getSupportedLanguages() {
        return this.config.supportedLanguages;
    }

    translate(key) {
        return this.getTranslation(key) || key;
    }

    // ========================================
    // CLEANUP
    // ========================================

    destroy() {
        this.observers.forEach(observer => observer.disconnect());
        this.observers.clear();
        
        if (this.mutationObserver) {
            this.mutationObserver.disconnect();
        }
        
        this.globalEventListeners.forEach((handler, eventName) => {
            document.removeEventListener(eventName, handler);
        });
        this.globalEventListeners.clear();
        
        this.dynamicElements.clear();
        this.translationCache.clear();
        
        const dropdown = document.getElementById('languageDropdown');
        if (dropdown) {
            dropdown.remove();
        }
        
        const indicator = document.getElementById('languageLoadingIndicator');
        if (indicator) {
            indicator.remove();
        }
    }
}

// ========================================
// STYLES INJECTION
// ========================================

function injectLanguageStyles() {
    const styles = `
        .language-dropdown {
            max-height: 300px;
            overflow-y: auto;
            min-width: 250px;
        }
        
        .language-option {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 8px 16px !important;
            transition: all 0.2s ease;
        }
        
        .language-option:hover {
            background-color: rgba(79, 172, 254, 0.1);
            transform: translateX(2px);
        }
        
        .language-option.active {
            background-color: rgba(79, 172, 254, 0.2);
            font-weight: 600;
        }
        
        .language-flag {
            font-size: 16px;
            min-width: 20px;
        }
        
        .language-name {
            font-weight: 500;
            flex: 1;
        }
        
        .language-english {
            color: #6c757d;
            font-size: 0.75rem;
        }
        
        .language-loading-indicator {
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(0, 0, 0, 0.9);
            color: white;
            padding: 20px 30px;
            border-radius: 10px;
            display: flex;
            align-items: center;
            gap: 15px;
            z-index: 10000;
            opacity: 0;
            transition: opacity 0.3s ease;
        }
        
        .language-loading-indicator.show {
            opacity: 1;
        }
        
        .loading-spinner {
            width: 20px;
            height: 20px;
            border: 2px solid #ffffff33;
            border-top: 2px solid #4facfe;
            border-radius: 50%;
            animation: spin 1s linear infinite;
        }
        
        .language-ripple {
            position: absolute;
            top: 50%;
            left: 50%;
            width: 0;
            height: 0;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.3);
            transform: translate(-50%, -50%);
            animation: language-ripple-animation 0.6s ease-out;
            pointer-events: none;
        }
        
        @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }
        
        @keyframes language-ripple-animation {
            0% {
                width: 0;
                height: 0;
                opacity: 1;
            }
            100% {
                width: 100px;
                height: 100px;
                opacity: 0;
            }
        }
        
        /* Text Morphing Animations */
        .text-morph-in {
            animation: textMorphIn 0.6s ease-out;
        }
        
        .text-morph-out {
            animation: textMorphOut 0.3s ease-in;
        }
        
        @keyframes textMorphIn {
            0% {
                opacity: 0;
                transform: translateY(10px) scale(0.95);
                filter: blur(2px);
            }
            50% {
                opacity: 0.7;
                transform: translateY(5px) scale(0.98);
                filter: blur(1px);
            }
            100% {
                opacity: 1;
                transform: translateY(0) scale(1);
                filter: blur(0);
            }
        }
        
        @keyframes textMorphOut {
            0% {
                opacity: 1;
                transform: translateY(0) scale(1);
                filter: blur(0);
            }
            100% {
                opacity: 0;
                transform: translateY(-5px) scale(0.95);
                filter: blur(1px);
            }
        }
        
        /* RTL Support */
        [dir="rtl"] .language-option {
            flex-direction: row-reverse;
        }
        
        [dir="rtl"] .dropdown-menu {
            right: 0;
            left: auto;
        }
        
        /* Responsive */
        @media (max-width: 768px) {
            .language-dropdown {
                min-width: 200px;
            }
            
            .language-english {
                display: none;
            }
        }
    `;
    
    const styleSheet = document.createElement('style');
    styleSheet.textContent = styles;
    document.head.appendChild(styleSheet);
}

// ========================================
// INITIALIZATION
// ========================================

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    injectLanguageStyles();
    window.languageManager = new LanguageManager();
});

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (window.languageManager) {
        window.languageManager.destroy();
    }
});
