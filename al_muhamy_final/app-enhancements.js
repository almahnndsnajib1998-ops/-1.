(function () {
  'use strict';

  const STORAGE_KEY = 'ym_criminal_v1';

  function validDatabase(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    if (!Array.isArray(value.cases)) return false;
    if (value.active !== null && typeof value.active !== 'string') return false;

    const ids = new Set();
    for (const item of value.cases) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
      if (typeof item.id !== 'string' || !item.id.trim() || typeof item.title !== 'string') return false;
      if (ids.has(item.id)) return false;
      ids.add(item.id);
      for (const key of ['intake', 'facts', 'parties', 'evidence', 'law', 'actions', 'drafts']) {
        if (item[key] !== undefined && !Array.isArray(item[key])) return false;
      }
    }

    return value.active === null || ids.has(value.active);
  }

  function normalizeDatabase(value) {
    const database = {
      ...value,
      cases: value.cases.map((item) => ({
        ...item,
        intake: Array.isArray(item.intake) ? item.intake : [],
        facts: Array.isArray(item.facts) ? item.facts : [],
        parties: Array.isArray(item.parties) ? item.parties : [],
        evidence: Array.isArray(item.evidence) ? item.evidence : [],
        law: Array.isArray(item.law) ? item.law : [],
        actions: Array.isArray(item.actions) ? item.actions : [],
        drafts: Array.isArray(item.drafts) ? item.drafts : []
      }))
    };
    const selected = database.cases.find((item) => item.id === database.active && !item.archivedAt);
    database.active = selected?.id || database.cases.find((item) => !item.archivedAt)?.id || null;
    return database;
  }

  function archiveCase(database, id, archivedAt = new Date().toISOString()) {
    const item = database.cases.find((entry) => entry.id === id && !entry.archivedAt);
    if (!item) return false;
    item.archivedAt = archivedAt;
    if (database.active === id) database.active = database.cases.find((entry) => !entry.archivedAt)?.id || null;
    return true;
  }

  function restoreCase(database, id) {
    const item = database.cases.find((entry) => entry.id === id && entry.archivedAt);
    if (!item) return false;
    delete item.archivedAt;
    if (!database.cases.some((entry) => entry.id === database.active && !entry.archivedAt)) database.active = id;
    return true;
  }

  function storeDraft(caseFile, draft) {
    if (!caseFile || !draft || typeof draft.id !== 'string' || !draft.id ||
        typeof draft.text !== 'string' || !draft.text.trim() ||
        !Array.isArray(caseFile.drafts)) return false;
    if (caseFile.drafts.some((item) => item.id === draft.id)) return false;
    caseFile.drafts.push({ ...draft });
    return true;
  }

  function removeDraft(caseFile, id) {
    if (!caseFile || !Array.isArray(caseFile.drafts)) return false;
    const index = caseFile.drafts.findIndex((item) => item.id === id);
    if (index < 0) return false;
    caseFile.drafts.splice(index, 1);
    return true;
  }

  function preflightStoredData() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) return;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
      if (validDatabase(parsed)) return;

      const recoveryKey = `${STORAGE_KEY}_recovery_${new Date().toISOString().replace(/[:.]/g, '-')}`;
      let recovered = false;
      try {
        window.localStorage.setItem(recoveryKey, raw);
        recovered = window.localStorage.getItem(recoveryKey) === raw;
      } catch (error) {
        console.error('تعذر حفظ نسخة استرداد من البيانات التالفة.', error);
      }
      if (!recovered) {
        window.alert('تعذر حفظ نسخة استرداد من البيانات التالفة؛ أبقينا البيانات الأصلية دون حذف. أفرغ مساحة التخزين ثم أعد المحاولة.');
        return;
      }
      window.localStorage.removeItem(STORAGE_KEY);
      window.alert('تعذر قراءة قاعدة البيانات المحلية؛ حُفظت نسخة خام للاسترداد إن أمكن، وبدأ التطبيق بملف فارغ.');
    } catch (error) {
      console.error('تعذر فحص التخزين المحلي.', error);
    }
  }

  function installCaseManagement() {
    if (typeof window.render !== 'function' || typeof window.save !== 'function') return;

    const originalRender = window.render;
    const originalMakeDraft = window.makeDraft;
    const navigation = document.getElementById('nav');
    const analysisButton = document.createElement('button');
    analysisButton.type = 'button';
    analysisButton.dataset.page = 'analysis';
    analysisButton.textContent = 'التحليل الجنائي';
    analysisButton.addEventListener('click', () => window.go('analysis'));
    navigation?.append(analysisButton);

    window.active = function () {
      return db.cases.find((item) => item.id === db.active && !item.archivedAt);
    };
    window.save = function () {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
        return true;
      } catch (error) {
        console.error('تعذر حفظ بيانات القضية في التخزين المحلي.', error);
        window.alert('تعذر حفظ التغييرات محلياً. صدّر نسخة احتياطية وتحقق من مساحة المتصفح قبل المتابعة.');
        return false;
      }
    };
    window.selectCase = function (id) {
      const item = db.cases.find((entry) => entry.id === id && !entry.archivedAt);
      if (!item) return;
      const previousActive = db.active;
      db.active = id;
      if (!window.save()) {
        db.active = previousActive;
        return;
      }
      window.go('home');
    };
    window.delCase = function (id) {
      const item = db.cases.find((entry) => entry.id === id && !entry.archivedAt);
      if (!item || !window.confirm('أرشفة القضية؟ ستبقى بياناتها محفوظة ويمكن استعادتها لاحقاً.')) return;
      const previousActive = db.active;
      if (!archiveCase(db, id)) return;
      if (!window.save()) {
        delete item.archivedAt;
        db.active = previousActive;
        return;
      }
      window.render();
    };

    function ensureRecordIds(current) {
      let changed = false;
      for (const key of ['intake', 'facts', 'parties', 'evidence', 'law', 'actions', 'drafts']) {
        for (const record of current[key] || []) {
          if (record.id) continue;
          record.id = globalThis.crypto?.randomUUID?.() || `record-${Date.now()}-${Math.random().toString(36).slice(2)}`;
          changed = true;
        }
      }
      if (changed) window.save();
    }

    function enhanceAssociationFields() {
      const current = window.active();
      if (!current) return;
      const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      })[character]);
      const factForm = document.getElementById('factform');
      if (factForm) {
        let partySelect = factForm.querySelector('[name="partyId"]');
        if (!partySelect) {
          const field = document.createElement('div');
          field.className = 'field';
          field.innerHTML = '<label>ربط الفعل بطرف مسجل</label><select name="partyId"></select>';
          factForm.querySelector('[name="actor"]').parentElement.after(field);
          partySelect = field.querySelector('select');
        }
        partySelect.innerHTML = '<option value="">غير مربوط / لم يسجل الطرف</option>' +
          current.parties.map((party) => `<option value="${safe(party.id)}">${safe(party.name || 'طرف دون اسم')} — ${safe(party.role || '')}</option>`).join('');
      }

      function renderDraftLibrary() {
        if (page !== 'drafts') return;
        const current = window.active();
        const output = document.getElementById('draftout');
        if (!current || !output) return;
        let section = document.getElementById('saved-drafts');
        if (!section) {
          section = document.createElement('div');
          section.id = 'saved-drafts';
          section.className = 'section card';
          output.after(section);
        }
        const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
          '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[character]);
        section.innerHTML = `<h3>المسودات المحفوظة في هذه القضية</h3>${current.drafts.length
          ? `<div class="list">${current.drafts.slice().reverse().map((draft) => `<div class="item"><div><strong>${safe(draft.title || 'مسودة')}</strong><div class="muted">${safe(draft.created || '')} · ${safe(draft.recipient || '')}</div></div><div class="actions"><button type="button" class="btn light" data-open-draft="${safe(draft.id)}">فتح</button><button type="button" class="btn danger" data-remove-draft="${safe(draft.id)}">حذف</button></div></div>`).join('')}</div>`
          : '<div class="empty">لا توجد مسودات محفوظة لهذه القضية.</div>'}`;
        section.querySelectorAll('[data-open-draft]').forEach((button) => {
          button.addEventListener('click', () => {
            const draft = current.drafts.find((item) => item.id === button.dataset.openDraft);
            if (draft) output.textContent = draft.text;
          });
        });
        section.querySelectorAll('[data-remove-draft]').forEach((button) => {
          button.addEventListener('click', () => {
            const id = button.dataset.removeDraft;
            if (!window.confirm('حذف هذه المسودة المحفوظة من القضية؟')) return;
            const index = current.drafts.findIndex((item) => item.id === id);
            if (index < 0) return;
            const [removed] = current.drafts.splice(index, 1);
            if (window.save()) window.render();
            else current.drafts.splice(index, 0, removed);
          });
        });
      }

      const evidenceForm = document.getElementById('evform');
      if (evidenceForm) {
        let factSelect = evidenceForm.querySelector('[name="factId"]');
        if (!factSelect) {
          const field = document.createElement('div');
          field.className = 'field full';
          field.innerHTML = '<label>الفعل المحدد المرتبط بهذا الدليل</label><select name="factId"></select>';
          evidenceForm.querySelector('[name="target"]').parentElement.after(field);
          factSelect = field.querySelector('select');
        }
        factSelect.innerHTML = '<option value="">غير مربوط / لم يسجل الفعل</option>' +
          current.facts.map((fact) => `<option value="${safe(fact.id)}">${safe(fact.title || 'فعل دون عنوان')}</option>`).join('');

        const cards = [...document.querySelectorAll('#app .section.list > .card')];
        current.evidence.forEach((item, index) => {
          const fact = current.facts.find((entry) => entry.id === item.factId);
          const card = cards[index];
          if (!card || card.querySelector('[data-fact-link]')) return;
          const link = document.createElement('p');
          link.className = 'muted';
          link.dataset.factLink = 'true';
          link.textContent = fact
            ? `الفعل المرتبط: ${fact.title || 'دون عنوان'}`
            : 'لا يوجد ربط صريح بفعل مسجل.';
          card.insertBefore(link, card.querySelector('button'));
        });
      }

      for (const form of document.querySelectorAll('#app form:not(#newcase)')) {
        if (form.querySelector('[name="id"]')) continue;
        const hidden = document.createElement('input');
        hidden.type = 'hidden';
        hidden.name = 'id';
        hidden.value = globalThis.crypto?.randomUUID?.() || `record-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        form.append(hidden);
      }
    }

    function editDialog() {
      let dialog = document.getElementById('case-edit-dialog');
      if (dialog) return dialog;
      dialog = document.createElement('dialog');
      dialog.id = 'case-edit-dialog';
      dialog.innerHTML = `
        <form class="formgrid" id="case-edit-form">
          <h3 class="field full">تعديل بيانات القضية</h3>
          <div class="field"><label for="edit-title">عنوان القضية</label><input id="edit-title" name="title" required></div>
          <div class="field"><label for="edit-client">اسم الموكل / المجني عليه</label><input id="edit-client" name="client"></div>
          <div class="field"><label for="edit-place">الجهة أو مكان الواقعة</label><input id="edit-place" name="place"></div>
          <div class="field"><label for="edit-number">رقم الملف</label><input id="edit-number" name="number"></div>
          <div class="field full actions"><button class="btn" type="submit">حفظ التعديل</button><button class="btn light" type="button" data-cancel>إلغاء</button></div>
        </form>`;
      document.body.append(dialog);
      dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
      dialog.querySelector('form').addEventListener('submit', (event) => {
        event.preventDefault();
        const item = db.cases.find((entry) => entry.id === dialog.dataset.caseId && !entry.archivedAt);
        if (!item) return;
        const values = Object.fromEntries(new FormData(event.currentTarget));
        const previous = { title: item.title, client: item.client, place: item.place, number: item.number };
        item.title = values.title.trim();
        item.client = values.client.trim();
        item.place = values.place.trim();
        item.number = values.number.trim();
        if (window.save()) {
          dialog.close();
          window.render();
        } else {
          Object.assign(item, previous);
        }
      });
      return dialog;
    }

    function enhanceCasesPage() {
      if (page !== 'cases') return;
      const list = document.querySelector('#app .section.card .list');
      if (!list) return;
      const rows = [...list.querySelectorAll('.item')];
      db.cases.forEach((item, index) => {
        const row = rows[index];
        if (!row) return;
        const controls = row.querySelector('.actions');
        if (!controls) return;
        const buttons = controls.querySelectorAll('button');
        const select = buttons[0];
        const archive = buttons[1];
        if (!select || !archive) return;

        if (item.archivedAt) {
          select.textContent = 'مؤرشفة';
          select.disabled = true;
          archive.textContent = 'استعادة';
          archive.className = 'btn light';
          archive.onclick = () => {
            const previousActive = db.active;
            const previousArchivedAt = item.archivedAt;
            if (!restoreCase(db, item.id)) return;
            if (window.save()) {
              window.render();
            } else {
              item.archivedAt = previousArchivedAt;
              db.active = previousActive;
            }
          };
          row.classList.add('archived-case');
        } else {
          select.disabled = false;
          archive.textContent = 'أرشفة';
          archive.onclick = () => window.delCase(item.id);
          const edit = document.createElement('button');
          edit.type = 'button';
          edit.className = 'btn light';
          edit.textContent = 'تعديل';
          edit.addEventListener('click', () => {
            const dialog = editDialog();
            dialog.dataset.caseId = item.id;
            for (const name of ['title', 'client', 'place', 'number']) {
              dialog.querySelector(`[name="${name}"]`).value = item[name] || '';
            }
            dialog.showModal();
          });
          controls.insertBefore(edit, archive);
        }
      });
      if (!list.dataset.archiveNote) {
        const note = document.createElement('p');
        note.className = 'muted';
        note.textContent = 'الحذف هنا أرشفة قابلة للاستعادة؛ لا تُمحى بيانات القضية نهائياً.';
        list.before(note);
        list.dataset.archiveNote = 'true';
      }
    }

    function renderAnalysisPage() {
      if (page !== 'analysis') return;
      const current = window.active();
      const root = document.getElementById('app');
      if (!current) {
        root.innerHTML = '<div class="topline"><h2>التحليل الجنائي</h2></div><div class="empty">أنشئ قضية أو افتح قضية غير مؤرشفة لبدء التحليل.</div>';
        return;
      }

      const result = window.CriminalAnalysis.analyzeCase(current);
      const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      })[character]);
      const severityName = { high: 'أولوية مرتفعة', medium: 'تحتاج استكمالاً', low: 'مراجعة' };
      root.innerHTML = `
        <div class="topline"><div><h2>التحليل الجنائي الأولي</h2><div class="muted">فحص قابل للتفسير لمدخلات القضية دون استنتاج جريمة أو مسؤولية.</div></div><span class="tag">القضية: ${safe(current.title)}</span></div>
        <div class="grid">
          <div class="card"><div class="muted">أفعال مسجلة</div><div class="metric">${result.summary.facts}</div></div>
          <div class="card"><div class="muted">أشخاص مسجلون</div><div class="metric">${result.summary.parties}</div></div>
          <div class="card"><div class="muted">أدلة مفهرسة</div><div class="metric">${result.summary.evidence}</div></div>
          <div class="card"><div class="muted">نواقص مرصودة</div><div class="metric">${result.summary.findings}</div></div>
        </div>
        <div class="section notice">${safe(result.disclaimer)}</div>
        <div class="section card"><div class="casehead"><h3>مصفوفة النواقص والإسناد</h3><button class="btn light" type="button" data-analysis-refresh>إعادة التحليل</button></div>
          ${result.findings.length ? `<div class="list">${result.findings.map((item) => `<div class="item"><div><strong>${safe(item.title)}</strong><span class="tag">${safe(severityName[item.severity] || item.severity)}</span><p>${safe(item.reason)}</p><div class="muted">الخطوة المقترحة: ${safe(item.nextStep)}</div></div><button class="btn light" type="button" data-analysis-page="${safe(item.entityType === 'party' ? 'parties' : item.entityType === 'evidence' ? 'evidence' : item.entityType === 'action' ? 'actions' : 'facts')}">فتح السجل</button></div>`).join('')}</div>` : '<div class="notice">لم تكشف قواعد اكتمال الحقول عن نواقص؛ هذه النتيجة لا تثبت صحة الوقائع أو اكتمال الأدلة.</div>'}
        </div>
        <div class="section card"><h3>الخط الزمني المسجل</h3>
          ${result.chronology.length ? `<div class="list">${result.chronology.map((item) => `<div class="item"><div><strong>${safe(item.date)}</strong><div>${safe(item.title)}</div></div><button class="btn light" type="button" data-analysis-page="facts">الوقائع</button></div>`).join('')}</div>` : '<div class="empty">لا توجد تواريخ قابلة للترتيب في سجلات الأفعال. أدخل تاريخاً واضحاً أو فترة مفهومة ثم راجعها يدوياً.</div>'}
        </div>`;
      root.querySelector('[data-analysis-refresh]').addEventListener('click', () => window.render());
      root.querySelectorAll('[data-analysis-page]').forEach((button) => {
        button.addEventListener('click', () => window.go(button.dataset.analysisPage));
      });
    }

    window.render = function () {
      originalRender();
      const current = window.active();
      if (current) ensureRecordIds(current);
      if (!db.cases.some((item) => item.id === db.active && !item.archivedAt)) {
        db.active = db.cases.find((item) => !item.archivedAt)?.id || null;
      }
      enhanceCasesPage();
      enhanceAssociationFields();
      renderAnalysisPage();
      renderDraftLibrary();
    };

    if (typeof originalMakeDraft === 'function') {
      window.makeDraft = function () {
        originalMakeDraft();
        const current = window.active();
        const output = document.getElementById('draftout');
        if (!current || !output) return;
        const type = document.getElementById('dtype')?.value || '';
        const titles = {
          complaint: 'شكوى جنائية',
          investigation: 'طلب تحقيق',
          evidence: 'مذكرة أدلة',
          comment: 'تعقيب'
        };
        const draft = {
          id: globalThis.crypto?.randomUUID?.() || `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          type,
          title: titles[type] || 'محرر جنائي',
          recipient: document.getElementById('recipient')?.value || '',
          requests: document.getElementById('requests')?.value || '',
          text: output.textContent,
          created: new Date().toISOString()
        };
        if (!storeDraft(current, draft)) {
          window.alert('تعذر حفظ المسودة؛ لم تُضف إلى القضية.');
          return;
        }
        if (!window.save()) {
          removeDraft(current, draft.id);
          return;
        }
        renderDraftLibrary();
      };
    }

    window.restore = function (event) {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onerror = () => window.alert('تعذرت قراءة ملف النسخة الاحتياطية.');
      reader.onload = () => {
        let imported;
        try {
          imported = JSON.parse(reader.result);
        } catch {
          window.alert('ملف النسخة الاحتياطية ليس JSON صالحاً.');
          event.target.value = '';
          return;
        }
        if (!validDatabase(imported)) {
          window.alert('بنية النسخة الاحتياطية غير صالحة أو تحتوي على معرفات قضايا مكررة.');
          event.target.value = '';
          return;
        }
        if (!window.confirm('سيستبدل الاستيراد جميع البيانات الحالية. هل صدّرت نسخة منها وتريد المتابعة؟')) {
          event.target.value = '';
          return;
        }
        const previous = db;
        db = normalizeDatabase(imported);
        if (window.save()) {
          window.render();
          window.alert('تم استيراد النسخة الاحتياطية.');
        } else {
          db = previous;
        }
        event.target.value = '';
      };
      reader.readAsText(file);
    };

    window.render();
  }

  preflightStoredData();
  window.CriminalEnhancements = Object.freeze({
    validDatabase, normalizeDatabase, archiveCase, restoreCase, storeDraft, removeDraft
  });
  window.addEventListener('DOMContentLoaded', installCaseManagement, { once: true });
})();
