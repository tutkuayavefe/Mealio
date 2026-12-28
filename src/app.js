import { cloud, authenticate, listGuestData } from './cloud-client.js?v=category1';
const { initStore, listData, addIngredient, saveMeal, deleteMeal, getMeal } = await import(cloud ? './cloud-store.js?v=category1' : './store.js?v=category1');

const $ = (selector, root = document) => root.querySelector(selector);
const els = {
  tastes: $('[data-tastes]'), categoryPicker: $('[data-recipe-categories]'), resultsTitle: $('#results-title'),
  search: $('#meal-search'), ingredientList: $('[data-ingredient-list]'), meals: $('[data-meal-grid]'),
  resultCount: $('[data-result-count]'), selectedCount: $('[data-selected-count]'), activeFilters: $('[data-active-filters]'),
  readyOnly: $('#ready-only'), clearSearch: $('.clear-search'), clearFilters: $('.clear-filters'), form: $('[data-meal-form]'), mealDialog: $('[data-meal-dialog]'),
  detailDialog: $('[data-detail-dialog]'), detailContent: $('[data-detail-content]'), formIngredients: $('[data-form-ingredients]'),
  formError: $('[data-form-error]'), photo: $('#meal-photo'), photoLabel: $('[data-photo-label]'), photoPreview: $('[data-photo-preview]'),
  photoRemove: $('[data-action="remove-photo"]'),
  loading: $('[data-loading]'), toast: $('[data-toast]'),
};
let data = { ingredients: [], meals: [] };
let selected = new Set();
let guestMode = false;
const writeActions = new Set(['new-meal','new-ingredient','edit-photo','edit-meal','delete-meal','remove-photo','add-inline-ingredient']);
let toastTimer;
let previewUrl = null;
let removeExistingPhoto = false;
const imageUrls = new WeakMap();

function normalized(value) { return String(value ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('tr'); }
function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function ingredientName(value) {
  if (typeof value === 'string') return data.ingredients.find(item => item.id === value)?.name ?? value;
  return value?.name ?? data.ingredients.find(item => item.id === value?.ingredientId)?.name ?? '';
}
function mealIngredientIds(meal) {
  return (meal.ingredientIds ?? meal.ingredients ?? []).map(item => typeof item === 'string' ? item : item?.id ?? item?.ingredientId).filter(Boolean);
}
function namesFor(meal) { return mealIngredientIds(meal).map(id => data.ingredients.find(item => item.id === id)?.name ?? ingredientName(id)).filter(Boolean); }
function textMatches(meal, query) {
  if (!query) return true;
  const haystack = normalized([meal.name, ...namesFor(meal)].join(' '));
  return haystack.includes(normalized(query));
}
function mealCategory(meal) { return meal?.category === 'to_try' ? 'to_try' : 'archive'; }
function activeCategory() {
  return els.categoryPicker?.querySelector('[aria-pressed="true"]')?.dataset.category === 'to_try' ? 'to_try' : 'archive';
}
function mealTaste(meal) {
  const name = normalized(meal.name);
  if (/(^| )tuzlu |tatlı patates|tatlı ekşi/.test(name)) return 'savory';
  return /(?:^|[^a-zçğıöşü])(?:tatlı|kurabiye|künefe|kek(?!ik)|cheesecake|brownie|browni|protein bar|muhallebi|baklava|puding|sütlaç|tiramisu|pasta(?!rma)|revani|şekerpare|helva|sufle|trileçe|kadayıf|dondurma|ekler|waffle|magnolia|çikolata|kakao|kestane şekeri)/u.test(name) ? 'sweet' : 'savory';
}
function activeTaste() {
  return els.tastes?.querySelector('[aria-pressed="true"]')?.dataset.taste ?? 'all';
}
function setTaste(value) {
  els.tastes.querySelectorAll('[data-taste]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.taste === value));
  });
}
function visibleMeals() {
  const query = els.search.value;
  const taste = activeTaste();
  return data.meals.filter(meal => mealCategory(meal) === activeCategory()
    && (taste === 'all' || mealTaste(meal) === taste)).map(meal => {
    const ids = [...new Set(mealIngredientIds(meal))];
    const missingIds = ids.filter(id => !selected.has(id));
    const matched = ids.length - missingIds.length;
    return { meal, matched, required: ids.length, missingIds };
  }).filter(item => textMatches(item.meal, query) && (!selected.size || (els.readyOnly?.checked ? item.required > 0 && item.matched === item.required : item.matched > 0)))
    .sort((a, b) => (selected.size ? b.matched / b.required - a.matched / a.required || b.matched - a.matched : 0)
      || normalized(a.meal.name).localeCompare(normalized(b.meal.name), 'tr'));
}
function matchLabel({ matched, required, missingIds }) {
  if (matched === required) return `Tüm malzemeler hazır (${matched}/${required})`;
  const missing = missingIds.map(ingredientName).filter(Boolean);
  return `${matched}/${required} malzeme hazır · Eksik: ${missing.join(', ')}`;
}
function imageUrl(meal) {
  const photo = meal.photo ?? meal.photoBlob ?? meal.image;
  if (photo instanceof Blob) {
    if (!imageUrls.has(photo)) imageUrls.set(photo, URL.createObjectURL(photo));
    return imageUrls.get(photo);
  }
  return meal.photoUrl ?? meal.imageUrl ?? (typeof photo === 'string' ? photo : '');
}
function setData(next = listData()) {
  data = { ingredients: next?.ingredients ?? [], meals: next?.meals ?? [] };
  const showPicker = !guestMode || data.meals.some(meal => mealCategory(meal) === 'to_try');
  els.categoryPicker.hidden = !showPicker;
  if (!showPicker) changeCategory('archive');
  renderIngredients(); renderMeals(); renderFormIngredients();
}
function changeCategory(category) {
  const value = category === 'to_try' ? 'to_try' : 'archive';
  els.categoryPicker.querySelectorAll('[data-category]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.category === value));
  });
  els.resultsTitle.textContent = value === 'to_try' ? 'Denemek İstediklerim' : 'Yemeklerin';
  renderMeals();
}
function renderIngredients() {
  const ingredients = [...data.ingredients].sort((a, b) => normalized(a.name).localeCompare(normalized(b.name), 'tr'));
  els.ingredientList.innerHTML = ingredients.length ? ingredients.map(item => `<button class="ingredient-chip" type="button" data-ingredient="${escapeHTML(item.id)}" aria-pressed="${selected.has(item.id)}">${escapeHTML(item.name)}</button>`).join('') : '<p class="ingredient-empty">Henüz malzeme eklenmemiş.</p>';
  els.selectedCount.textContent = `${selected.size} seçili`;
  els.clearFilters.hidden = selected.size === 0;
  els.activeFilters.innerHTML = [...selected].map(id => {
    const item = data.ingredients.find(ingredient => ingredient.id === id);
    return item ? `<span class="active-filter">${escapeHTML(item.name)}<button type="button" data-remove-ingredient="${escapeHTML(id)}" aria-label="${escapeHTML(item.name)} filtresini kaldır">×</button></span>` : '';
  }).join('');
}
function renderMeals() {
  const results = visibleMeals();
  els.resultCount.textContent = `${results.length} yemek`;
  els.clearSearch.hidden = !els.search.value;
  if (results.length) {
    els.meals.innerHTML = results.map(item => {
      const { meal } = item;
      const names = namesFor(meal);
      const src = imageUrl(meal);
      return `<article class="meal-card" tabindex="0" role="button" data-meal-id="${escapeHTML(meal.id)}" aria-label="${escapeHTML(meal.name)} detayını aç">
        <div class="meal-photo">${src ? `<img src="${escapeHTML(src)}" alt="${escapeHTML(meal.name)}" loading="lazy">` : '<span class="meal-placeholder" aria-hidden="true">✳</span>'}</div>
        <div class="meal-body"><h3 class="meal-title">${escapeHTML(meal.name)}</h3><div class="meal-tags">${names.slice(0, 3).map(name => `<span class="meal-tag">${escapeHTML(name)}</span>`).join('')}${names.length > 3 ? `<span class="meal-tag more">+${names.length - 3}</span>` : ''}</div>${selected.size ? `<p class="match-note">${escapeHTML(matchLabel(item))}</p>` : ''}</div>
      </article>`;
    }).join('');
  } else {
    const hasFilters = Boolean(els.search.value || selected.size || activeTaste() !== 'all');
    els.meals.innerHTML = `<div class="empty-state"><span class="empty-mark" aria-hidden="true">${hasFilters ? '⌕' : '✳'}</span><h3>${hasFilters ? 'Uygun tarif bulamadık' : activeCategory() === 'to_try' ? 'Henüz denenecek tarif yok' : 'Tarif defterin henüz boş'}</h3><p>${hasFilters ? 'Aramayı veya filtreleri değiştirip tekrar dene.' : 'Sevdiğin yemekleri ekle; malzemelerin hazır olduğunda burada buluşalım.'}</p>${hasFilters ? '<button class="button button-dark" type="button" data-action="clear-filters">Filtreleri temizle</button>' : guestMode ? '' : '<button class="button button-dark" type="button" data-action="new-meal">İlk yemeğini ekle</button>'}</div>`;
  }
}
function renderFormIngredients() {
  const current = new Set([...els.form.querySelectorAll('[name="ingredientIds"]:checked')].map(input => input.value));
  els.formIngredients.innerHTML = data.ingredients.length ? data.ingredients.map(item => `<label class="form-ingredient"><input type="checkbox" name="ingredientIds" value="${escapeHTML(item.id)}" ${current.has(item.id) ? 'checked' : ''}><span>${escapeHTML(item.name)}</span></label>`).join('') : '<p class="ingredient-empty">Önce bir malzeme ekle.</p>';
}
function openMealForm(meal = null, photoOnly = false) {
  if (guestMode) return;
  els.form.classList.toggle('photo-only', photoOnly);
  $('[data-recipe-fields]').hidden = photoOnly;
  els.form.dataset.version = meal?.updatedAt ?? ""; els.form.reset(); els.formError.hidden = true; els.formError.textContent = '';
  els.form.elements.id.value = meal?.id ?? '';
  els.form.elements.name.value = meal?.name ?? '';
  els.form.elements.category.value = meal ? mealCategory(meal) : activeCategory();
  els.form.elements.instructions.value = meal?.instructions ?? '';
  $('[data-dialog-eyebrow]').textContent = meal ? 'Tarif defterini düzenle' : 'Tarif defterine ekle';
  $('#dialog-title').textContent = meal ? 'Yemeği düzenle' : 'Yeni yemek';
  $('[data-save-button]').textContent = meal ? 'Değişiklikleri kaydet' : 'Yemeği kaydet';
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  removeExistingPhoto = false;
  const existingPhoto = meal?.photo instanceof Blob ? meal.photo : null;
  previewUrl = existingPhoto ? URL.createObjectURL(existingPhoto) : meal?.photoUrl ?? null;
  els.photoPreview.innerHTML = previewUrl ? `<img src="${escapeHTML(previewUrl)}" alt="Mevcut yemek fotoğrafı">` : '';
  els.photoLabel.textContent = previewUrl ? 'Yeni fotoğraf seç' : 'Bir fotoğraf seç';
  els.photoRemove.hidden = !previewUrl;
  renderFormIngredients();
  const ingredientIds = new Set(mealIngredientIds(meal ?? {}));
  els.form.querySelectorAll('[name="ingredientIds"]').forEach(input => { input.checked = ingredientIds.has(input.value); });
  els.mealDialog.showModal();
  els.mealDialog.scrollTop = 0;
  if (photoOnly) {
    $('[data-dialog-eyebrow]').textContent = meal.name;
    $('#dialog-title').textContent = previewUrl ? 'Fotoğrafı değiştir' : 'Fotoğraf ekle';
    els.photo.focus({preventScroll:true});
  } else $('#meal-name').focus();
}
function toast(message) {
  els.toast.textContent = message; els.toast.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => els.toast.classList.remove('visible'), 2400);
}
let revision = 0;
async function refresh() {
  const request = ++revision;
  const snapshot = await (guestMode ? listGuestData() : listData());
  if (request === revision) setData(snapshot);
}
async function createIngredient(rawName) {
  if (guestMode) throw new Error('Misafirler yalnızca tarifleri görüntüleyebilir.');
  const name = rawName.trim();
  if (!name) return null;
  const existing = data.ingredients.find(item => normalized(item.name) === normalized(name));
  if (existing) return existing;
  const created = await addIngredient(name);
  await refresh();
  return created ?? data.ingredients.find(item => normalized(item.name) === normalized(name));
}
function openDetails(id) {
  const meal = data.meals.find(item => item.id === id);
  if (!meal) return;
  const src = imageUrl(meal);
  const ingredients = namesFor(meal);
  const isToTry = meal.category === 'to_try';
  const notesHTML = escapeHTML(meal.instructions).replace(/https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]+\/?/g, url => `<a class="recipe-source" href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`);
  els.detailContent.innerHTML = `<div class="photo-cover">${src ? `<img class="detail-photo${isToTry ? ' detail-photo-original' : ''}" src="${escapeHTML(src)}" alt="${escapeHTML(meal.name)}">` : '<div class="detail-photo" aria-hidden="true">✳</div>'}${guestMode ? '' : `<button class="edit-photo" type="button" data-action="edit-photo" data-id="${escapeHTML(id)}"><span aria-hidden="true">✎</span> ${src ? "Fotoğrafı değiştir" : "Fotoğraf ekle"}</button>`}</div><div class="detail-content"><p class="eyebrow">${isToTry ? 'Denemek İstediklerim' : 'Tutku ve Ezgi’nin tarifleri'}</p><h2 id="detail-title">${escapeHTML(meal.name)}</h2><div class="detail-ingredients">${ingredients.map(name => `<span class="meal-tag">${escapeHTML(name)}</span>`).join('')}</div>${meal.instructions ? `<section class="detail-section"><h3>Hazırlanışı</h3><p>${notesHTML}</p></section>` : '<section class="detail-section"><p>Bu yemek için henüz pişirme notu eklenmemiş.</p></section>'}${guestMode ? '' : `<div class="detail-actions"><button class="button delete-button" type="button" data-action="delete-meal" data-id="${escapeHTML(id)}">Yemeği sil</button><button class="button button-dark" type="button" data-action="edit-meal" data-id="${escapeHTML(id)}">Düzenle</button></div>`}</div>`;
  els.detailDialog.showModal();
  els.detailContent.scrollTop = 0;
}

function showFormError(message) {
  els.formError.textContent = message;
  els.formError.hidden = false;
}

const inlineName = $('#new-ingredient-name');
const inlineButton = $('[data-action="add-inline-ingredient"]');
inlineName.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    inlineButton.click();
  }
});

async function addInlineIngredient() {
  if (!inlineName.value.trim()) { inlineName.focus(); return; }
  els.formError.hidden = true;
  inlineButton.disabled = true;
  inlineName.readOnly = true;
  try {
    const created = await createIngredient(inlineName.value);
    const checkbox = [...els.form.querySelectorAll('[name="ingredientIds"]')]
      .find(input => input.value === created.id);
    if (!checkbox) throw new Error('Malzeme seçilemedi. Lütfen tekrar dene.');
    checkbox.checked = true;
    inlineName.value = '';
  } finally {
    inlineButton.disabled = false;
    inlineName.readOnly = false;
    inlineName.focus();
  }
}

document.addEventListener('click', event => {
  handleClick(event).catch(error => {
    const message = error.message || 'İşlem tamamlanamadı. Lütfen tekrar dene.';
    if (els.mealDialog.open) showFormError(message);
    else window.alert(message);
  });
});

async function handleClick(event) {
  const tasteButton = event.target.closest('[data-taste]');
  if (tasteButton) {
    setTaste(tasteButton.dataset.taste);
    renderMeals();
    return;
  }
  const categoryButton = event.target.closest('[data-category]');
  if (categoryButton && !els.categoryPicker.hidden) {
    changeCategory(categoryButton.dataset.category);
    return;
  }
  const ingredientButton = event.target.closest('[data-ingredient]');
  if (ingredientButton) {
    const id = ingredientButton.dataset.ingredient;
    selected.has(id) ? selected.delete(id) : selected.add(id);
    renderIngredients(); renderMeals();
    els.ingredientList.querySelector('[data-ingredient="' + CSS.escape(id) + '"]')?.focus();
    return;
  }
  const remove = event.target.closest('[data-remove-ingredient]');
  if (remove) { selected.delete(remove.dataset.removeIngredient); renderIngredients(); renderMeals(); return; }
  const action = event.target.closest('[data-action]');
  if (action) {
    if (guestMode && writeActions.has(action.dataset.action)) return;
    switch (action.dataset.action) {
      case 'new-meal': openMealForm(); break;
      case 'new-ingredient': openMealForm(); $('#new-ingredient-name').focus(); break;
      case 'clear-filters': setTaste('all'); selected.clear(); els.search.value = ''; if (els.readyOnly) els.readyOnly.checked = false; renderIngredients(); renderMeals(); break;
      case 'close-dialog': els.mealDialog.close(); break;
      case 'close-detail': els.detailDialog.close(); break;
      case 'remove-photo': {
        removeExistingPhoto = true;
        els.photo.value = '';
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = null;
        els.photoPreview.innerHTML = '';
        els.photoLabel.textContent = 'Bir fotoğraf seç';
        els.photoRemove.hidden = true;
        break;
      }
      case 'edit-photo': {
        const meal = data.meals.find(item => item.id === action.dataset.id);
        if (!meal) throw new Error('Tarif bulunamadı.');
        els.detailDialog.close();
        openMealForm(meal, true);
        els.photo.click();
        break;
      }
      case 'edit-meal': {
        await refresh();
        const meal = data.meals.find(item => item.id === action.dataset.id);
        if (!meal) { els.detailDialog.close(); throw new Error('Tarif silinmiş.'); }
        els.detailDialog.close(); openMealForm(meal); break;
      }
      case 'delete-meal': {
        const meal = data.meals.find(item => item.id === action.dataset.id);
        if (meal && window.confirm(`“${meal.name}” yemeğini silmek istiyor musun?`)) {
          await deleteMeal(meal.id,meal.updatedAt); els.detailDialog.close(); await refresh(); toast('Yemek silindi.');
        }
        break;
      }
      case 'add-inline-ingredient': await addInlineIngredient(); break;
    }
    return;
  }
  const card = event.target.closest('[data-meal-id]');
  if (card) openDetails(card.dataset.mealId);
}
els.meals.addEventListener('keydown', event => {
  const card = event.target.closest('[data-meal-id]');
  if (card && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openDetails(card.dataset.mealId); }
});
els.search.addEventListener('input', renderMeals);
els.readyOnly?.addEventListener('change', renderMeals);
els.clearSearch.addEventListener('click', () => { els.search.value = ''; renderMeals(); els.search.focus(); });
els.photo.addEventListener('change', () => {
  const file = els.photo.files?.[0];
  if (!file) return;
  els.photoRemove.hidden = false;
  removeExistingPhoto = false;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = file ? URL.createObjectURL(file) : null;
  els.photoLabel.textContent = file?.name ?? 'Bir fotoğraf seç';
  els.photoPreview.innerHTML = previewUrl ? `<img src="${escapeHTML(previewUrl)}" alt="Seçilen fotoğraf önizlemesi">` : '';
});
els.form.addEventListener('submit', async event => {
  event.preventDefault();
  if (guestMode) return;
  els.formError.hidden = true;
  if (inlineButton.disabled || $('[data-save-button]').disabled) return;
  if (!els.form.elements.name.value.trim()) return showFormError('Yemek adı gir.');
  if (inlineName.value.trim()) {
    showFormError('Yazdığın malzemeyi Ekle ile seç veya alanı temizle.');
    inlineName.focus();
    return;
  }
  const ingredientIds = [...els.form.querySelectorAll('[name="ingredientIds"]:checked')].map(input => input.value);
  if (!ingredientIds.length) { els.formError.textContent = 'En az bir malzeme seç veya ekle.'; els.formError.hidden = false; return; }
  const submit = $('[data-save-button]'); submit.disabled = true; submit.textContent = 'Kaydediliyor…';
  try {
    const id = els.form.elements.id.value || undefined;
    const chosenPhoto = els.photo.files?.[0];
    const photoOnly = els.form.classList.contains('photo-only');
    if (photoOnly && !chosenPhoto && !removeExistingPhoto) {
      showFormError('Önce yeni bir fotoğraf seç veya Vazgeç düğmesine bas.');
      return;
    }
    const category = els.form.elements.category.value;
    if (category === 'archive' && id && mealCategory(data.meals.find(meal => meal.id === id)) === 'to_try' && !window.confirm('Bu tarifi Tariflerimiz kategorisine taşırsan misafirler de görebilir. Devam edilsin mi?')) return;
    await saveMeal({ id, category, expectedTime:els.form.dataset.version || null, name: els.form.elements.name.value.trim(), instructions: els.form.elements.instructions.value.trim(), ingredientIds, photo: chosenPhoto ?? (removeExistingPhoto ? null : (id ? undefined : null)) });
    els.mealDialog.close(); await refresh();
    if (category !== activeCategory()) changeCategory(category);
    toast(photoOnly ? 'Fotoğraf güncellendi.' : id ? 'Tarif güncellendi.' : 'Yemek tarif defterine eklendi.');
    if (photoOnly) openDetails(id);
  } catch (error) {
    els.formError.textContent = error?.message || 'Yemek kaydedilemedi. Lütfen tekrar dene.'; els.formError.hidden = false;
  } finally {
    submit.disabled = false; submit.textContent = els.form.elements.id.value ? 'Değişiklikleri kaydet' : 'Yemeği kaydet';
  }
});
els.mealDialog.addEventListener('click', event => { if (event.target === els.mealDialog) els.mealDialog.close(); });
els.detailDialog.addEventListener('click', event => { if (event.target === els.detailDialog) els.detailDialog.close(); });

els.loading.hidden = false;
try {
  if (cloud) {
    guestMode = (await authenticate()) === 'guest';
    $('.topbar-note').textContent = guestMode ? 'Misafir · Yalnızca görüntüleme' : 'Ortak tarif defteri';
  }
  document.body.dataset.mode = guestMode ? 'guest' : 'member';
  if (!guestMode) await initStore();
  await refresh();
  if (cloud) {
    const sync = () => {
      if (!document.hidden && !document.querySelector('dialog[open]')) {
        refresh().catch(() => toast('Arşiv yenilenemedi. Bağlantını kontrol et.'));
      }
    };
    document.addEventListener('visibilitychange', sync);
    setInterval(sync, 60000);
  }
}
catch (error) {
  console.error('Mealio verisi başlatılamadı:', error);
  const message = error?.message || 'Yerel veriye erişirken bir sorun oluştu.';
  els.meals.innerHTML = `<div class="empty-state"><span class="empty-mark">!</span><h3>Tarif defteri açılamadı</h3><p>${escapeHTML(message)} Sayfayı yenileyip tekrar dene.</p><button class="button button-dark" type="button" onclick="location.reload()">Yeniden dene</button></div>`;
} finally { els.loading.hidden = true; }
