(function () {
  'use strict';

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function analyzeCase(caseFile) {
    const findings = [];
    const facts = Array.isArray(caseFile?.facts) ? caseFile.facts : [];
    const parties = Array.isArray(caseFile?.parties) ? caseFile.parties : [];
    const evidence = Array.isArray(caseFile?.evidence) ? caseFile.evidence : [];
    const actions = Array.isArray(caseFile?.actions) ? caseFile.actions : [];

    function add(code, severity, entityType, entityId, title, reason, nextStep) {
      findings.push({ code, severity, entityType, entityId, title, reason, nextStep });
    }

    facts.forEach((fact, index) => {
      const id = fact.id || `fact-${index + 1}`;
      const label = text(fact.title) || `الفعل ${index + 1}`;
      if (!text(fact.act)) {
        add('FACT_DESCRIPTION_MISSING', 'high', 'fact', id, `${label}: الوصف المادي غير مكتمل`,
          'لا يوجد وصف للفعل في حقل الوصف المادي.', 'سجّل الفعل كما نُسب، منفصلاً عن الاستنتاج والنتيجة.');
      }
      if (!text(fact.actor)) {
        add('FACT_ACTOR_MISSING', 'high', 'fact', id, `${label}: الفاعل غير محدد`,
          'حقل الشخص المنسوب إليه فارغ؛ لا يمكن استنتاج الفاعل من الحضور أو القرابة.', 'حدّد الشخص المنسوب أو صرّح بأن الفاعل مجهول.');
      }
      if (!text(fact.date)) {
        add('FACT_DATE_MISSING', 'medium', 'fact', id, `${label}: التاريخ غير محدد`,
          'لا توجد قيمة في حقل التاريخ أو الفترة.', 'حدّد التاريخ أو الفترة ومصدر تحديدهما.');
      }
      if (!text(fact.source)) {
        add('FACT_SOURCE_MISSING', 'high', 'fact', id, `${label}: مصدر المعلومة غير محدد`,
          'لا يوجد مصدر مسجل لهذا الوصف.', 'ميّز المشاهدة المباشرة عن السماع والاستنتاج واربطها بمصدرها.');
      }
      if (!text(fact.result)) {
        add('FACT_RESULT_MISSING', 'medium', 'fact', id, `${label}: النتيجة أو الأثر غير موضح`,
          'حقل النتيجة أو الأثر فارغ؛ لا يفترض التحليل تحقق نتيجة.', 'سجّل الأثر المدعى أو اذكر صراحة عدم ثبوت نتيجة.');
      }
    });

    parties.forEach((party, index) => {
      const id = party.id || `party-${index + 1}`;
      const label = text(party.name) || `الطرف ${index + 1}`;
      if (!text(party.act)) {
        add('PARTY_ACT_MISSING', 'high', 'party', id, `${label}: لا يوجد فعل محدد منسوب`,
          'حقل الفعل المنسوب فارغ.', 'حدّد الفعل المادي المنسوب لهذا الشخص تحديداً.');
      }
      if (!text(party.proof)) {
        add('PARTY_ATTRIBUTION_BASIS_MISSING', 'high', 'party', id, `${label}: أساس الإسناد غير مدون`,
          'لا يوجد دليل إسناد مسجل للطرف.', 'بيّن دليل النسبة ومصدره، أو سجّل أن الإسناد غير متحقق.');
      }
      if (!text(party.counter)) {
        add('PARTY_ALTERNATIVE_NOT_RECORDED', 'low', 'party', id, `${label}: الاحتمال المقابل غير مدون`,
          'لا توجد ملاحظة مسجلة عن نفي الإسناد أو تفسير بديل.', 'اختبر ما قد ينفي الإسناد دون افتراض ثبوته.');
      }
    });

    evidence.forEach((item, index) => {
      const id = item.id || `evidence-${index + 1}`;
      const label = text(item.name) || `الدليل ${index + 1}`;
      for (const [field, code, caption, step] of [
        ['source', 'EVIDENCE_SOURCE_MISSING', 'المصدر أو الحائز غير محدد', 'سجّل مصدر الدليل وحائزه وكيفية الحصول عليه.'],
        ['target', 'EVIDENCE_TARGET_MISSING', 'الواقعة المستهدفة غير محددة', 'حدّد الواقعة المراد إثباتها دون تعميم.'],
        ['integrity', 'EVIDENCE_INTEGRITY_UNASSESSED', 'سلامة الدليل غير مقيمة', 'وثّق الأصل والاكتمال والحيازة وأي فحص لازم.'],
        ['supports', 'EVIDENCE_VALUE_MISSING', 'وجه الدلالة غير موضح', 'بيّن ما يدل عليه الدليل وما لا يدل عليه.'],
        ['challenge', 'EVIDENCE_LIMITS_MISSING', 'القصور أو التعارض غير مدون', 'سجّل حدود الدلالة والتعارضات المحتملة، ولو لم تُعرف بعد.']
      ]) {
        if (!text(item[field])) {
          add(code, field === 'source' || field === 'target' ? 'high' : 'medium', 'evidence', id,
            `${label}: ${caption}`, `حقل «${field}» فارغ.`, step);
        }
      }
    });

    actions.forEach((action, index) => {
      const id = action.id || `action-${index + 1}`;
      const label = text(action.title) || `الإجراء ${index + 1}`;
      if (text(action.status) === 'نفذ بمستند' && !text(action.proof)) {
        add('ACTION_EXECUTION_PROOF_MISSING', 'high', 'action', id, `${label}: التنفيذ بلا مرجع مستند`,
          'الإجراء موسوم بأنه منفذ بمستند لكن مرجع الإثبات فارغ.', 'أرفق مرجع مستند التنفيذ أو صحح الحالة.');
      }
      if (text(action.status) === 'صدر قرار ولم يثبت تنفيذه' && text(action.execution)) {
        add('ACTION_EXECUTION_STATUS_REVIEW', 'medium', 'action', id, `${label}: راجع حالة التنفيذ`,
          'يوجد وصف تنفيذ مع حالة تفيد أن التنفيذ لم يثبت.', 'راجع المستند وحدّث الحالة أو وضح أن الوصف يخص خطوة غير منفذة.');
      }
    });

    const datedFacts = facts
      .map((fact, index) => {
        const date = text(fact.date);
        const timestamp = date ? Date.parse(date) : NaN;
        return { id: fact.id || `fact-${index + 1}`, title: text(fact.title) || `الفعل ${index + 1}`, date, timestamp };
      })
      .filter((fact) => Number.isFinite(fact.timestamp))
      .sort((left, right) => left.timestamp - right.timestamp || left.title.localeCompare(right.title, 'ar'));

    return {
      generatedAt: new Date().toISOString(),
      disclaimer: 'فحص اكتمال محلي للحقول فقط؛ لا يثبت الوقائع ولا يحدد جريمة أو مسؤولية ولا يتحقق من صحة الأدلة أو النصوص.',
      summary: {
        facts: facts.length,
        parties: parties.length,
        evidence: evidence.length,
        actions: actions.length,
        findings: findings.length,
        high: findings.filter((item) => item.severity === 'high').length
      },
      findings,
      chronology: datedFacts
    };
  }

  window.CriminalAnalysis = Object.freeze({ analyzeCase });
})();
