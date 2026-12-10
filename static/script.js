const form = document.getElementById('analysisForm');
const urlInput = document.getElementById('urlInput');
const submitBtn = document.getElementById('submitBtn');
const statusContainer = document.getElementById('statusContainer');
const resultContainer = document.getElementById('resultContainer');
const errorContainer = document.getElementById('errorContainer');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const statusMessage = document.getElementById('statusMessage');
const resultContent = document.getElementById('resultContent');
const errorText = document.getElementById('errorText');
const resultInfo = document.getElementById('resultInfo');
const costInfo = document.getElementById('costInfo');
const costValue = document.getElementById('costValue');
const resultActions = document.getElementById('resultActions');
const exportDocxBtn = document.getElementById('exportDocxBtn');
const newAnalysisBtn = document.getElementById('newAnalysisBtn');
const instrumentsBlock = document.getElementById('instrumentsBlock');
const analysisSection = document.getElementById('analysisSection');
const btnUsefulTools = document.getElementById('btnUsefulTools');
const btnAnalysis = document.getElementById('btnAnalysis');
const usefulToolsModalOverlay = document.getElementById('usefulToolsModalOverlay');
const usefulToolsCloseBtn = document.getElementById('usefulToolsCloseBtn');
const btnMdToDocxFromModal = document.getElementById('btnMdToDocxFromModal');
const btnMdToDocxCustomFromModal = document.getElementById('btnMdToDocxCustomFromModal');
const backToInstrumentsBtn = document.getElementById('backToInstrumentsBtn');
const toolModalOverlay = document.getElementById('toolModalOverlay');
const toolModalCloseBtn = document.getElementById('toolModalCloseBtn');
const toolModalSourceStep = document.getElementById('toolModalSourceStep');
const toolModalSaveStep = document.getElementById('toolModalSaveStep');
const btnSourceFromFile = document.getElementById('btnSourceFromFile');
const btnSourceFromClipboard = document.getElementById('btnSourceFromClipboard');
const toolModalClipboardPanel = document.getElementById('toolModalClipboardPanel');
const clipboardMdText = document.getElementById('clipboardMdText');
const btnBuildDocxFromClipboard = document.getElementById('btnBuildDocxFromClipboard');
const btnSaveAsDocx = document.getElementById('btnSaveAsDocx');
const btnSaveAsPdf = document.getElementById('btnSaveAsPdf');
const toolModalError = document.getElementById('toolModalError');
const mdFileInput = document.getElementById('mdFileInput');
const toolModalTitle = document.getElementById('toolModalTitle');
const mdDocxPandocDefaultRow = document.getElementById('mdDocxPandocDefaultRow');
const mdDocxPandocDefault = document.getElementById('mdDocxPandocDefault');
const mdDocxPostprocessSettings = document.getElementById('mdDocxPostprocessSettings');
const mdDocxListMarkerRow = document.getElementById('mdDocxListMarkerRow');

/** Готовый DOCX после конвертации — для шага «Сохранить в docx / pdf» */
let pendingDocxBlob = null;
let pendingDocxFilename = 'document.docx';
const TEXT_CONVERT_MAX_CHARS = 500000;
const entryBtn = document.getElementById('entryBtn');
const loginModalOverlay = document.getElementById('loginModalOverlay');
const loginPasswordInput = document.getElementById('loginPasswordInput');
const loginError = document.getElementById('loginError');
const loginSubmitBtn = document.getElementById('loginSubmitBtn');
const loginCancelBtn = document.getElementById('loginCancelBtn');
const adminModalOverlay = document.getElementById('adminModalOverlay');
const adminNewPasswordInput = document.getElementById('adminNewPasswordInput');
const adminConfirmPasswordInput = document.getElementById('adminConfirmPasswordInput');
const adminError = document.getElementById('adminError');
const adminSaveBtn = document.getElementById('adminSaveBtn');
const adminCloseBtn = document.getElementById('adminCloseBtn');

const AUTH_STORAGE_KEY = 'analysisUnlocked';
const ADMIN_CODE = '123654+';

// При загрузке: кнопка анализа активна только если ранее был выполнен вход
if (btnAnalysis) {
    btnAnalysis.disabled = !sessionStorage.getItem(AUTH_STORAGE_KEY);
}

let currentTaskId = null;
let currentResult = null;
let statusCheckInterval = null;
let currentProgress = 0; // Текущее значение прогресса (только увеличивается)

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const url = urlInput.value.trim();
    if (!url) return;
    
    // Скрываем предыдущие результаты и ошибки
    resultContainer.style.display = 'none';
    resultInfo.style.display = 'none';
    errorContainer.style.display = 'none';
    costInfo.style.display = 'none';
    resultActions.style.display = 'none';
    
    // Блокируем форму
    submitBtn.disabled = true;
    submitBtn.querySelector('.btn-text').style.display = 'none';
    submitBtn.querySelector('.btn-loader').style.display = 'block';
    urlInput.disabled = true;
    
    // Показываем статус
    statusContainer.style.display = 'block';
    currentProgress = 0; // Сбрасываем прогресс при новом анализе
    progressFill.style.width = '0%';
    progressText.textContent = '0%';
    statusMessage.textContent = 'Запуск анализа...';
    
    try {
        const response = await fetch('/api/analyze', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ url: url })
        });
        
        // Проверяем Content-Type перед парсингом JSON
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/json')) {
            throw new Error('Сервер вернул не JSON ответ');
        }
        
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error || 'Ошибка при запуске анализа');
        }
        
        currentTaskId = data.task_id;
        startStatusPolling();
        
    } catch (error) {
        showError(error.message);
        resetForm();
    }
});

function startStatusPolling() {
    if (statusCheckInterval) {
        clearInterval(statusCheckInterval);
    }
    
    statusCheckInterval = setInterval(async () => {
        if (!currentTaskId) return;
        
        try {
            const response = await fetch(`/api/status/${currentTaskId}`);
            
            // Проверяем, что ответ успешный и это JSON
            if (!response.ok) {
                // Если ответ не OK, пытаемся получить JSON ошибки
                let errorData;
                try {
                    errorData = await response.json();
                } catch (e) {
                    // Если не JSON, значит это HTML страница ошибки
                    throw new Error(`Ошибка ${response.status}: ${response.statusText}`);
                }
                throw new Error(errorData.error || `Ошибка ${response.status}`);
            }
            
            // Проверяем Content-Type
            const contentType = response.headers.get('content-type');
            if (!contentType || !contentType.includes('application/json')) {
                throw new Error('Сервер вернул не JSON ответ');
            }
            
            const data = await response.json();
            
            if (data.status === 'completed') {
                clearInterval(statusCheckInterval);
                
                // Убеждаемся, что результат есть
                if (!data.result) {
                    showError('Результат анализа не найден');
                    resetForm();
                    return;
                }
                
                // Приоритетно используем стоимость из статуса, затем из результата
                let finalCost = null;
                if (data.cost !== null && data.cost !== undefined) {
                    finalCost = data.cost;
                } else if (data.result.cost !== null && data.result.cost !== undefined) {
                    finalCost = data.result.cost;
                }
                
                // Устанавливаем стоимость в результат
                data.result.cost = finalCost;
                
                // Добавляем task_id в результат для экспорта
                data.result.task_id = currentTaskId;
                
                console.log('Отображение результата:', {
                    cost: finalCost,
                    hasResult: !!data.result,
                    taskId: currentTaskId
                });
                
                showResult(data.result);
                resetForm();
                // НЕ очищаем поле ввода - пользователь может использовать кнопку "Анализ другого сайта"
            } else if (data.status === 'error') {
                clearInterval(statusCheckInterval);
                showError(data.message);
                resetForm();
            } else if (data.status === 'processing') {
                updateProgress(data.progress, data.message);
            }
        } catch (error) {
            clearInterval(statusCheckInterval);
            const errorMessage = error.message || 'Ошибка при проверке статуса';
            console.error('Ошибка при проверке статуса:', error);
            showError(errorMessage);
            resetForm();
        }
    }, 2000); // Проверяем каждые 2 секунды
}

function updateProgress(progress, message) {
    // Прогресс может только увеличиваться, никогда не уменьшаться
    // Используем Math.max, чтобы гарантировать, что прогресс не откатывается назад
    const newProgress = Math.max(currentProgress, Math.min(progress, 100));
    
    // Обновляем только если прогресс действительно увеличился
    if (newProgress > currentProgress) {
        currentProgress = newProgress;
        progressFill.style.width = `${currentProgress}%`;
        progressText.textContent = `${currentProgress}%`;
    }
    
    // Сообщение обновляем всегда (может меняться независимо от прогресса)
    if (message) {
        statusMessage.textContent = message;
    }
}

function showResult(result) {
    statusContainer.style.display = 'none';
    resultContainer.style.display = 'block';
    resultInfo.style.display = 'flex';
    
    // Сохраняем результат и task_id для экспорта
    currentResult = result;
    // currentTaskId уже должен быть установлен, но убеждаемся
    if (!currentTaskId && result.task_id) {
        currentTaskId = result.task_id;
    }
    
    // Форматируем результат
    const formattedResult = formatResult(result.result);
    resultContent.textContent = formattedResult;
    
    // Отображаем стоимость анализа
    console.log('Попытка отобразить стоимость:', result.cost, typeof result.cost);
    
    const costValueNum = result.cost !== null && result.cost !== undefined && 
                        result.cost !== 'None' && result.cost !== '' && 
                        !isNaN(parseFloat(result.cost)) ? parseFloat(result.cost) : null;
    
    if (costValueNum !== null) {
        costValue.textContent = `${costValueNum.toFixed(2)} руб.`;
        costInfo.style.display = 'inline-flex';
        console.log('Стоимость отображена:', costValueNum);
    } else {
        costValue.textContent = 'Недоступно';
        costInfo.style.display = 'inline-flex';
        console.log('Стоимость недоступна');
    }
    
    // Показываем кнопки действий
    resultActions.style.display = 'flex';
    
    // Прокручиваем к результатам
    resultInfo.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function formatResult(text) {
    // Простое форматирование текста
    return text;
}

function showError(message) {
    statusContainer.style.display = 'none';
    errorContainer.style.display = 'block';
    errorText.textContent = message;
    
    // Прокручиваем к ошибке
    errorContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function resetForm() {
    submitBtn.disabled = false;
    submitBtn.querySelector('.btn-text').style.display = 'block';
    submitBtn.querySelector('.btn-loader').style.display = 'none';
    urlInput.disabled = false;
    currentTaskId = null;
}

// Обработчик экспорта в DOCX
exportDocxBtn.addEventListener('click', async () => {
    // Используем task_id из результата или сохраненный currentTaskId
    const taskIdForExport = currentResult?.task_id || currentTaskId;
    
    if (!taskIdForExport || !currentResult) {
        showError('Нет данных для экспорта');
        return;
    }
    
    try {
        exportDocxBtn.disabled = true;
        exportDocxBtn.querySelector('span').textContent = '⏳ Экспорт...';
        
        const response = await fetch(`/api/export/${taskIdForExport}`, {
            method: 'GET',
        });
        
        if (!response.ok) {
            // Пытаемся получить JSON ошибки
            let errorData;
            try {
                const contentType = response.headers.get('content-type');
                if (contentType && contentType.includes('application/json')) {
                    errorData = await response.json();
                } else {
                    throw new Error(`Ошибка ${response.status}: ${response.statusText}`);
                }
            } catch (e) {
                throw new Error(`Ошибка при экспорте: ${response.status} ${response.statusText}`);
            }
            throw new Error(errorData.error || 'Ошибка при экспорте');
        }
        
        // Получаем файл
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `analysis_${currentResult.company_name || 'report'}_${new Date().toISOString().split('T')[0]}.docx`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        
        exportDocxBtn.querySelector('span').textContent = '✅ Экспортировано';
        setTimeout(() => {
            exportDocxBtn.querySelector('span').textContent = '📄 Экспорт в DOCX';
            exportDocxBtn.disabled = false;
        }, 2000);
        
    } catch (error) {
        showError(`Ошибка экспорта: ${error.message}`);
        exportDocxBtn.querySelector('span').textContent = '📄 Экспорт в DOCX';
        exportDocxBtn.disabled = false;
    }
});

// Обработчик нового анализа
newAnalysisBtn.addEventListener('click', () => {
    // Скрываем результаты и ошибки
    resultContainer.style.display = 'none';
    resultInfo.style.display = 'none';
    errorContainer.style.display = 'none';
    
    // Очищаем данные
    currentTaskId = null;
    currentResult = null;
    resultContent.textContent = '';
    
    // Очищаем поле ввода и фокусируемся
    urlInput.value = '';
    urlInput.focus();
    
    // Прокручиваем к форме
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

// Закрытие результатов и ошибок (если есть кнопка закрытия)
const closeResultBtn = document.getElementById('closeResult');
if (closeResultBtn) {
    closeResultBtn.addEventListener('click', () => {
        resultContainer.style.display = 'none';
        resultInfo.style.display = 'none';
        // Очищаем поле ввода для новой итерации
        urlInput.value = '';
        urlInput.focus();
    });
}

document.getElementById('closeError').addEventListener('click', () => {
    errorContainer.style.display = 'none';
});

function setPostprocessSettingsEnabled(enabled) {
    if (!mdDocxPostprocessSettings) return;
    const inputs = mdDocxPostprocessSettings.querySelectorAll('input, select');
    inputs.forEach(el => {
        el.disabled = !enabled;
    });
}

function hideUsefulToolsModal() {
    if (!usefulToolsModalOverlay) return;
    usefulToolsModalOverlay.style.display = 'none';
    usefulToolsModalOverlay.setAttribute('aria-hidden', 'true');
}

function clearPendingDocx() {
    pendingDocxBlob = null;
    pendingDocxFilename = 'document.docx';
}

function closeToolModal() {
    if (!toolModalOverlay) return;
    toolModalOverlay.style.display = 'none';
    toolModalOverlay.setAttribute('aria-hidden', 'true');
    clearPendingDocx();
    if (toolModalClipboardPanel) toolModalClipboardPanel.style.display = 'none';
    if (clipboardMdText) clipboardMdText.value = '';
}

function collectMdDocxFormData(extra = {}) {
    const formData = new FormData();
    Object.entries(extra).forEach(([key, value]) => {
        if (value !== undefined && value !== null) formData.append(key, value);
    });
    const spacing = {
        normal: { before: parseInt(document.getElementById('mdDocxNormalBefore')?.value || 0, 10) || 0, after: parseInt(document.getElementById('mdDocxNormalAfter')?.value || 0, 10) || 0 },
        heading1: { before: parseInt(document.getElementById('mdDocxH1Before')?.value || 12, 10) || 0, after: parseInt(document.getElementById('mdDocxH1After')?.value || 6, 10) || 0 },
        heading2: { before: parseInt(document.getElementById('mdDocxH2Before')?.value || 10, 10) || 0, after: parseInt(document.getElementById('mdDocxH2After')?.value || 4, 10) || 0 },
        heading3: { before: parseInt(document.getElementById('mdDocxH3Before')?.value || 8, 10) || 0, after: parseInt(document.getElementById('mdDocxH3After')?.value || 4, 10) || 0 },
        heading4: { before: parseInt(document.getElementById('mdDocxH4Before')?.value || 6, 10) || 0, after: parseInt(document.getElementById('mdDocxH4After')?.value || 2, 10) || 0 },
    };
    formData.append('spacing', JSON.stringify(spacing));
    const engine = extra.engine || (toolModalOverlay && toolModalOverlay.dataset.engine) || 'pandoc';
    const usePandocDefault = (engine === 'pandoc' && document.getElementById('mdDocxPandocDefault')?.checked);
    formData.append('use_pandoc_default', usePandocDefault ? '1' : '0');
    const options = {
        line_spacing: parseFloat(document.getElementById('mdDocxLineSpacing')?.value || 1.15),
        table_font_size: parseInt(document.getElementById('mdDocxTableFont')?.value || 9, 10) || 9,
        main_font_size: parseInt(document.getElementById('mdDocxMainFont')?.value || 11, 10) || 11,
        alternating_rows: document.getElementById('mdDocxAlternatingRows')?.checked !== false,
        list_marker: document.getElementById('mdDocxListMarker')?.value || 'default',
    };
    formData.append('options', JSON.stringify(options));
    return formData;
}

function filenameFromContentDisposition(headerValue, fallback) {
    let filename = fallback;
    if (headerValue && headerValue.includes('filename=')) {
        const m = headerValue.match(/filename\*=(?:UTF-8'')?([^';\n]+)/i)
            || headerValue.match(/filename=['"]?([^'";\n]+)/);
        if (m) {
            try {
                filename = decodeURIComponent(m[1].trim().replace(/^"(.*)"$/, '$1'));
            } catch (_) {
                filename = m[1].trim();
            }
        }
    }
    return filename;
}

function triggerBlobDownload(blob, filename) {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    requestAnimationFrame(() => {
        a.click();
        setTimeout(() => {
            window.URL.revokeObjectURL(url);
            if (a.parentNode) document.body.removeChild(a);
        }, 300);
    });
}

async function fetchConvertedBlob(response, fallbackName) {
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok) {
        let msg = `Ошибка ${response.status}: ${response.statusText}`;
        if (contentType.includes('application/json')) {
            try {
                const err = await response.json();
                msg = err.error || msg;
            } catch (_) {}
        }
        throw new Error(msg);
    }
    if (contentType.includes('application/json')) {
        const data = await response.json();
        throw new Error(data.error || 'Ошибка конвертации');
    }
    const blob = await response.blob();
    if (!blob || blob.size === 0) {
        throw new Error('Сервер вернул пустой файл');
    }
    const filename = filenameFromContentDisposition(
        response.headers.get('content-disposition'),
        fallbackName
    );
    return { blob, filename };
}

function showToolModalError(message) {
    if (toolModalError) {
        toolModalError.textContent = message;
        toolModalError.style.display = 'block';
    } else {
        showError(message);
    }
}

function hideToolModalError() {
    if (toolModalError) {
        toolModalError.style.display = 'none';
        toolModalError.textContent = '';
    }
}

function networkConvertErrorMessage(raw) {
    const text = (raw || '').trim();
    if (text === 'Failed to fetch' || text.toLowerCase().includes('failed to fetch')) {
        return 'Не удалось связаться с сервером. Проверьте, что приложение запущено и страница открыта по адресу сервера (например http://localhost:5000).';
    }
    if (text.toLowerCase().includes('network') || text.toLowerCase().includes('load')) {
        return 'Ошибка сети или сервер не отвечает. Убедитесь, что приложение запущено.';
    }
    return 'Ошибка при конвертации: ' + text;
}

function applyEngineSettingsUi(engine) {
    if (mdDocxPandocDefaultRow) {
        mdDocxPandocDefaultRow.style.display = engine === 'pandoc' ? 'block' : 'none';
    }
    if (mdDocxListMarkerRow) {
        mdDocxListMarkerRow.style.display = engine === 'custom' ? 'flex' : 'none';
    }
    if (mdDocxPostprocessSettings) {
        mdDocxPostprocessSettings.style.display = 'block';
    }
    if (engine === 'pandoc' && mdDocxPandocDefault) {
        setPostprocessSettingsEnabled(!mdDocxPandocDefault.checked);
    } else {
        setPostprocessSettingsEnabled(true);
    }
}

function showToolModalStep(step) {
    if (!toolModalOverlay) return;
    toolModalOverlay.dataset.step = step;
    if (toolModalSourceStep) {
        toolModalSourceStep.style.display = step === 'source' ? 'block' : 'none';
    }
    if (toolModalSaveStep) {
        toolModalSaveStep.style.display = step === 'save' ? 'block' : 'none';
    }
}

function openMdConvertModal(engine) {
    if (!toolModalOverlay) return;
    const resolvedEngine = engine || 'pandoc';
    clearPendingDocx();
    toolModalOverlay.dataset.engine = resolvedEngine;
    toolModalOverlay.style.display = 'flex';
    toolModalOverlay.setAttribute('aria-hidden', 'false');
    hideToolModalError();
    if (toolModalClipboardPanel) toolModalClipboardPanel.style.display = 'none';
    if (clipboardMdText) clipboardMdText.value = '';
    showToolModalStep('source');
    if (toolModalTitle) {
        toolModalTitle.textContent = resolvedEngine === 'custom'
            ? 'MD → DOCX / PDF (свой алгоритм)'
            : 'MD → DOCX / PDF (Pandoc)';
    }
    applyEngineSettingsUi(resolvedEngine);
}

function openSaveStep(blob, filename) {
    pendingDocxBlob = blob;
    pendingDocxFilename = filename || 'document.docx';
    hideToolModalError();
    showToolModalStep('save');
    if (toolModalTitle) {
        const engine = toolModalOverlay?.dataset.engine || 'pandoc';
        toolModalTitle.textContent = engine === 'custom'
            ? 'Сохранение (свой алгоритм)'
            : 'Сохранение (Pandoc)';
    }
}

async function buildDocxFromFormData(formData, engine, fallbackName) {
    const apiUrl = engine === 'custom' ? '/api/convert/md-to-docx' : '/api/convert/md-to-docx-pandoc';
    const response = await fetch(apiUrl, { method: 'POST', body: formData });
    return fetchConvertedBlob(response, fallbackName);
}

if (mdDocxPandocDefault) {
    mdDocxPandocDefault.addEventListener('change', () => {
        const engine = toolModalOverlay?.dataset.engine || 'pandoc';
        if (engine === 'pandoc') {
            setPostprocessSettingsEnabled(!mdDocxPandocDefault.checked);
        }
    });
}

// «Полезные инструменты» — открытие модалки
if (btnUsefulTools && usefulToolsModalOverlay) {
    btnUsefulTools.addEventListener('click', () => {
        usefulToolsModalOverlay.style.display = 'flex';
        usefulToolsModalOverlay.setAttribute('aria-hidden', 'false');
    });
}
if (usefulToolsCloseBtn && usefulToolsModalOverlay) {
    usefulToolsCloseBtn.addEventListener('click', () => hideUsefulToolsModal());
}
if (usefulToolsModalOverlay) {
    usefulToolsModalOverlay.addEventListener('click', (e) => {
        if (e.target === usefulToolsModalOverlay) hideUsefulToolsModal();
    });
}
if (btnMdToDocxFromModal && toolModalOverlay) {
    btnMdToDocxFromModal.addEventListener('click', () => {
        hideUsefulToolsModal();
        openMdConvertModal('pandoc');
    });
}
if (btnMdToDocxCustomFromModal && toolModalOverlay) {
    btnMdToDocxCustomFromModal.addEventListener('click', () => {
        hideUsefulToolsModal();
        openMdConvertModal('custom');
    });
}

// Кнопка «Анализ корпоративного сайта» — показываем секцию анализа
if (btnAnalysis && instrumentsBlock && analysisSection) {
    btnAnalysis.addEventListener('click', () => {
        instrumentsBlock.style.display = 'none';
        analysisSection.style.display = 'block';
    });
}

// «К инструментам» — возврат на главный экран с двумя кнопками
if (backToInstrumentsBtn && instrumentsBlock && analysisSection) {
    backToInstrumentsBtn.addEventListener('click', () => {
        instrumentsBlock.style.display = 'block';
        analysisSection.style.display = 'none';
        errorContainer.style.display = 'none';
    });
}

// ——— Скрытый режим администратора: Вход и смена пароля ———
function showLoginModal() {
    if (loginModalOverlay && loginPasswordInput) {
        loginPasswordInput.value = '';
        if (loginError) { loginError.style.display = 'none'; loginError.textContent = ''; }
        loginModalOverlay.style.display = 'flex';
        loginModalOverlay.setAttribute('aria-hidden', 'false');
        loginPasswordInput.focus();
    }
}
function hideLoginModal() {
    if (loginModalOverlay) {
        loginModalOverlay.style.display = 'none';
        loginModalOverlay.setAttribute('aria-hidden', 'true');
    }
}
function showAdminModal() {
    if (adminModalOverlay && adminNewPasswordInput && adminConfirmPasswordInput) {
        adminNewPasswordInput.value = '';
        adminConfirmPasswordInput.value = '';
        if (adminError) { adminError.style.display = 'none'; adminError.textContent = ''; }
        adminModalOverlay.style.display = 'flex';
        adminModalOverlay.setAttribute('aria-hidden', 'false');
        adminNewPasswordInput.focus();
    }
}
function hideAdminModal() {
    if (adminModalOverlay) {
        adminModalOverlay.style.display = 'none';
        adminModalOverlay.setAttribute('aria-hidden', 'true');
    }
}

if (entryBtn) {
    entryBtn.addEventListener('click', () => showLoginModal());
}

if (loginSubmitBtn && loginPasswordInput) {
    async function doLogin() {
        const password = loginPasswordInput.value.trim();
        if (!password) return;
        if (password === ADMIN_CODE) {
            hideLoginModal();
            showAdminModal();
            return;
        }
        try {
            const response = await fetch('/api/auth/check', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password })
            });
            const data = await response.json();
            if (!response.ok) {
                throw new Error((data && data.error) || `Ошибка ${response.status}`);
            }
            if (data.ok && !data.admin) {
                sessionStorage.setItem(AUTH_STORAGE_KEY, '1');
                if (btnAnalysis) btnAnalysis.disabled = false;
                hideLoginModal();
            } else {
                sessionStorage.removeItem(AUTH_STORAGE_KEY);
                if (btnAnalysis) btnAnalysis.disabled = true;
                if (loginError) {
                    loginError.textContent = 'Неверный пароль';
                    loginError.style.display = 'block';
                }
            }
        } catch (e) {
            sessionStorage.removeItem(AUTH_STORAGE_KEY);
            if (btnAnalysis) btnAnalysis.disabled = true;
            if (loginError) {
                loginError.textContent = 'Ошибка проверки пароля';
                loginError.style.display = 'block';
            }
        }
    }
    loginSubmitBtn.addEventListener('click', doLogin);
    loginPasswordInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
}
if (loginCancelBtn) {
    loginCancelBtn.addEventListener('click', () => hideLoginModal());
}
if (loginModalOverlay) {
    loginModalOverlay.addEventListener('click', (e) => {
        if (e.target === loginModalOverlay) hideLoginModal();
    });
}

if (adminSaveBtn && adminNewPasswordInput && adminConfirmPasswordInput) {
    adminSaveBtn.addEventListener('click', async () => {
        const newPwd = adminNewPasswordInput.value;
        const confirmPwd = adminConfirmPasswordInput.value;
        if (adminError) { adminError.style.display = 'none'; adminError.textContent = ''; }
        if (newPwd !== confirmPwd) {
            if (adminError) {
                adminError.textContent = 'Пароли не совпадают';
                adminError.style.display = 'block';
            }
            return;
        }
        if (!newPwd.trim()) {
            if (adminError) {
                adminError.textContent = 'Введите новый пароль';
                adminError.style.display = 'block';
            }
            return;
        }
        try {
            const response = await fetch('/api/auth/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ admin_key: ADMIN_CODE, new_password: newPwd.trim() })
            });
            const data = await response.json();
            if (response.ok && data.ok) {
                hideAdminModal();
            } else {
                if (adminError) {
                    adminError.textContent = (data && data.error) || 'Ошибка сохранения';
                    adminError.style.display = 'block';
                }
            }
        } catch (e) {
            if (adminError) {
                adminError.textContent = 'Ошибка сети';
                adminError.style.display = 'block';
            }
        }
    });
}
if (adminCloseBtn) {
    adminCloseBtn.addEventListener('click', () => hideAdminModal());
}
if (adminModalOverlay) {
    adminModalOverlay.addEventListener('click', (e) => {
        if (e.target === adminModalOverlay) hideAdminModal();
    });
}

if (toolModalCloseBtn && toolModalOverlay) {
    toolModalCloseBtn.addEventListener('click', () => closeToolModal());
}
if (toolModalOverlay) {
    toolModalOverlay.addEventListener('click', (e) => {
        if (e.target === toolModalOverlay) closeToolModal();
    });
}

if (btnSourceFromFile && mdFileInput) {
    btnSourceFromFile.addEventListener('click', () => {
        hideToolModalError();
        if (toolModalClipboardPanel) toolModalClipboardPanel.style.display = 'none';
        mdFileInput.value = '';
        mdFileInput.click();
    });
}

function stripHtmlToPlainClient(html) {
    try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
        doc.querySelectorAll('p, div, tr, li, h1, h2, h3, h4, h5, h6, table').forEach((el) => {
            el.appendChild(doc.createTextNode('\n'));
        });
        return (doc.body && doc.body.textContent) ? doc.body.textContent : '';
    } catch (_) {
        return html.replace(/<[^>]+>/g, ' ');
    }
}

function validateTextLength(text) {
    if (!text || !String(text).trim()) {
        return 'Вставьте или выберите непустой текст.';
    }
    if (String(text).length > TEXT_CONVERT_MAX_CHARS) {
        return `Текст слишком большой: ${String(text).length} символов. Максимум — ${TEXT_CONVERT_MAX_CHARS} символов.`;
    }
    return null;
}

async function pasteClipboardIntoTextarea() {
    if (!clipboardMdText) return;
    try {
        let text = '';
        if (navigator.clipboard && navigator.clipboard.read) {
            try {
                const items = await navigator.clipboard.read();
                let html = '';
                let plain = '';
                for (const item of items) {
                    if (item.types.includes('text/html')) {
                        html = await (await item.getType('text/html')).text();
                    }
                    if (item.types.includes('text/plain')) {
                        plain = await (await item.getType('text/plain')).text();
                    }
                }
                // Из Word часто полезнее HTML→текст; иначе берём plain
                if (html && /<[a-zA-Z][^>]*>/.test(html) && (html.includes('<p') || html.includes('<div') || html.includes('<body'))) {
                    text = stripHtmlToPlainClient(html);
                } else {
                    text = plain || stripHtmlToPlainClient(html);
                }
            } catch (_) {
                // fallback ниже
            }
        }
        if (!text && navigator.clipboard && navigator.clipboard.readText) {
            text = await navigator.clipboard.readText();
        }
        if (!text || !text.trim()) {
            clipboardMdText.focus();
            showToolModalError('Буфер обмена пуст или недоступен. Вставьте текст вручную: Ctrl+V.');
            return;
        }
        const lenErr = validateTextLength(text);
        if (lenErr) {
            showToolModalError(lenErr);
            return;
        }
        clipboardMdText.value = text;
        clipboardMdText.focus();
    } catch (e) {
        clipboardMdText.focus();
        showToolModalError('Не удалось прочитать буфер (нужно разрешение браузера). Вставьте текст вручную: Ctrl+V.');
    }
}

if (btnSourceFromClipboard) {
    btnSourceFromClipboard.addEventListener('click', async () => {
        hideToolModalError();
        if (toolModalClipboardPanel) {
            toolModalClipboardPanel.style.display = 'block';
        }
        await pasteClipboardIntoTextarea();
    });
}

if (mdFileInput) {
    mdFileInput.addEventListener('change', async () => {
        const file = mdFileInput.files[0];
        if (!file) return;
        const name = (file.name || '').toLowerCase();
        if (!(/\.(md|markdown|txt)$/i.test(name))) {
            showToolModalError('Допустимы только файлы .md и .txt');
            mdFileInput.value = '';
            return;
        }
        const engine = (toolModalOverlay && toolModalOverlay.dataset.engine) || 'pandoc';
        hideToolModalError();
        if (btnSourceFromFile) btnSourceFromFile.disabled = true;
        if (btnSourceFromClipboard) btnSourceFromClipboard.disabled = true;
        try {
            const preview = await file.text();
            const lenErr = validateTextLength(preview);
            if (lenErr) {
                showToolModalError(lenErr);
                return;
            }
            // Отправляем текст (файл уже прочитан) — так же, как из буфера
            const formData = collectMdDocxFormData({
                md_text: preview,
                engine,
                filename: file.name || 'document',
            });
            const fallback = (file.name || 'document').replace(/\.[^/.]+$/, '') + '_converted.docx';
            const { blob, filename } = await buildDocxFromFormData(formData, engine, fallback);
            openSaveStep(blob, filename);
        } catch (e) {
            showToolModalError(networkConvertErrorMessage(e.message || String(e)) + ' Выберите файл снова.');
        } finally {
            mdFileInput.value = '';
            if (btnSourceFromFile) btnSourceFromFile.disabled = false;
            if (btnSourceFromClipboard) btnSourceFromClipboard.disabled = false;
        }
    });
}

if (btnBuildDocxFromClipboard) {
    btnBuildDocxFromClipboard.addEventListener('click', async () => {
        const text = (clipboardMdText && clipboardMdText.value) || '';
        const lenErr = validateTextLength(text);
        if (lenErr) {
            showToolModalError(lenErr === 'Вставьте или выберите непустой текст.'
                ? 'Сначала вставьте текст в окно.'
                : lenErr);
            return;
        }
        const engine = (toolModalOverlay && toolModalOverlay.dataset.engine) || 'custom';
        hideToolModalError();
        btnBuildDocxFromClipboard.disabled = true;
        try {
            const formData = collectMdDocxFormData({
                md_text: text,
                engine,
                filename: 'clipboard',
            });
            const { blob, filename } = await buildDocxFromFormData(formData, engine, 'clipboard.docx');
            openSaveStep(blob, filename);
        } catch (e) {
            showToolModalError(networkConvertErrorMessage(e.message || String(e)));
        } finally {
            btnBuildDocxFromClipboard.disabled = false;
        }
    });
}

if (btnSaveAsDocx) {
    btnSaveAsDocx.addEventListener('click', () => {
        if (!pendingDocxBlob) {
            showToolModalError('Документ ещё не сформирован. Вернитесь и загрузите Markdown.');
            return;
        }
        hideToolModalError();
        triggerBlobDownload(pendingDocxBlob, pendingDocxFilename || 'document.docx');
        // Окно остаётся открытым — можно сохранить и в PDF
    });
}

if (btnSaveAsPdf) {
    btnSaveAsPdf.addEventListener('click', async () => {
        if (!pendingDocxBlob) {
            showToolModalError('Документ ещё не сформирован. Вернитесь и загрузите Markdown.');
            return;
        }
        hideToolModalError();
        btnSaveAsPdf.disabled = true;
        if (btnSaveAsDocx) btnSaveAsDocx.disabled = true;
        try {
            const formData = new FormData();
            const docxName = pendingDocxFilename || 'document.docx';
            formData.append('file', pendingDocxBlob, docxName.endsWith('.docx') ? docxName : `${docxName}.docx`);
            const response = await fetch('/api/convert/docx-to-pdf', { method: 'POST', body: formData });
            const fallbackPdf = docxName.replace(/\.docx$/i, '') + '.pdf';
            const { blob, filename } = await fetchConvertedBlob(response, fallbackPdf);
            triggerBlobDownload(blob, filename);
            // Окно остаётся открытым — можно сохранить и в DOCX
        } catch (e) {
            showToolModalError(networkConvertErrorMessage(e.message || String(e)));
        } finally {
            btnSaveAsPdf.disabled = false;
            if (btnSaveAsDocx) btnSaveAsDocx.disabled = false;
        }
    });
}
