import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    FaUser, FaWeight, FaHeartbeat, FaVial, FaNotesMedical,
    FaExclamationCircle, FaPills, FaArrowLeft, FaPlay, FaPlus, FaTrash,
    FaUserShield, FaRobot, FaMoneyBillWave, FaFileMedical, FaChartLine,
    FaCopy, FaTimes, FaChevronDown, FaChevronRight, FaSpinner, 
    FaExclamationTriangle, FaMicrophone, FaMicrophoneSlash
} from 'react-icons/fa';
import supabase from '../utils/supabase';
import CDSSDisplay from '../components/CDSS/CDSSDisplay';
import DRNAssessment from '../components/Patient/DRNAssessment';
import PhAssistPlan from '../components/Patient/PhAssistPlan';
import PatientOutcome from '../components/Patient/PatientOutcome';
import CostSection from '../components/Patient/CostSection';
import { FREQUENCY_CODES, normalizeFrequency } from '../constants/frequencyCodes';

// Standard frequency codes matching Eskender's specifications (1: Once daily/QD, 2: Twice daily/BID, 3: TID, 4: QID)
const frequencyOptions = FREQUENCY_CODES;

// ✅ Route options (icons removed)
const routeOptions = [
    { value: 'po', label: 'Oral' },
    { value: 'SL', label: 'Sublingual' },
    { value: 'IV', label: 'Intravenous' },
    { value: 'IM', label: 'Intramuscular' },
    { value: 'SubQ', label: 'Subcutaneous' },
    { value: 'Topical', label: 'Topical' },
    { value: 'Inhalation', label: 'Inhalation' },
    { value: 'Nasal', label: 'Nasal' },
    { value: 'Ophthalmic', label: 'Ophthalmic' },
    { value: 'Otic', label: 'Otic' },
    { value: 'Rectal', label: 'Rectal' },
    { value: 'Vaginal', label: 'Vaginal' },
    { value: 'Intraarticular', label: 'Intraarticular' },
    { value: 'IT', label: 'Intrathecal' },
    { value: 'Epidural', label: 'Epidural' },
    { value: 'Transdermal', label: 'Transdermal Patch' },
    { value: 'IP', label: 'Intraperitoneal' },
    { value: 'NG', label: 'NG tube' },
    { value: 'GT', label: 'Gastric tube' }
];

const MAIN_CATEGORIES = [
    { id: 'demography', label: 'Demography', icon: FaUser },
    { id: 'anthropometry', label: 'Anthropometry', icon: FaWeight },
    { id: 'vitals', label: 'Vitals', icon: FaHeartbeat },
    { id: 'labs', label: 'Labs', icon: FaVial },
    { id: 'diagnosis', label: 'Diagnosis', icon: FaNotesMedical },
    { id: 'special_conditions', label: 'Special Conditions', icon: FaExclamationCircle },
    { id: 'medications', label: 'Medications', icon: FaPills }
];

/**
 * Generate a stable key from a lab test name.
 * e.g. "Serum Creatinine" -> "serum_creatinine"
 *      "eGFR"             -> "egfr"
 *      "Total Bilirubin"  -> "total_bilirubin"
 */
const slugifyLabName = (name) =>
    String(name || '')
        .toLowerCase()
        .trim()
        .replace(/ /g, '_')
        .replace(/[^a-z0-9_]/g, '');

/**
 * Optional: map specific display names to CDSS-expected keys.
 * If LabSettings adds a `cdss_key` column later, prefer that.
 */
const LAB_KEY_ALIASES = {
    'creatinine': 'serum_creatinine',
    'serum_creatinine': 'serum_creatinine',
    'estimated_gfr': 'egfr',
    'gfr': 'egfr',
    'egfr': 'egfr',
    'platelets': 'platelet_count',
    'platelet_count': 'platelet_count',
    'platelet': 'platelet_count',
    'wbc': 'wbc_count',
    'wbc_count': 'wbc_count',
    'hemoglobin': 'hemoglobin',
    'haemoglobin': 'hemoglobin',
    'hgb': 'hemoglobin'
};

const getLabKey = (test) => {
    // Prefer explicit cdss_key if the DB provides one
    if (test.cdss_key) return test.cdss_key;
    const slug = slugifyLabName(test.name);
    return LAB_KEY_ALIASES[slug] || slug;
};

// ============================================================
// VOICE ENTRY COMPONENT
// Uses browser Speech Recognition API. No AI API required.
// ============================================================

const VoiceEntry = ({
    onApply,
    placeholder = 'Speak the information for this section...'
}) => {
    const recognitionRef = useRef(null);

    const [listening, setListening] = useState(false);
    const [transcript, setTranscript] = useState('');
    const [error, setError] = useState('');

    const startListening = () => {
        const SpeechRecognition =
            window.SpeechRecognition ||
            window.webkitSpeechRecognition;

        if (!SpeechRecognition) {
            setError(
                'Speech recognition is not supported in this browser. Please use a supported version of Chrome or Edge.'
            );
            return;
        }

        setError('');
        setTranscript('');

        const recognition = new SpeechRecognition();

        // Change to en-AU if you prefer Australian English.
        recognition.lang = 'en-US';

        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event) => {
            let finalText = '';

            for (
                let i = event.resultIndex;
                i < event.results.length;
                i++
            ) {
                if (event.results[i].isFinal) {
                    finalText +=
                        event.results[i][0].transcript + ' ';
                }
            }

            if (finalText.trim()) {
                setTranscript((previous) =>
                    `${previous} ${finalText}`.trim()
                );
            }
        };

        recognition.onerror = (event) => {
            setError(
                `Speech recognition error: ${event.error}`
            );
            setListening(false);
        };

        recognition.onend = () => {
            setListening(false);
        };

        recognitionRef.current = recognition;

        try {
            recognition.start();
            setListening(true);
        } catch (err) {
            console.error('Microphone error:', err);
            setError(
                'Unable to start microphone. Please try again.'
            );
            setListening(false);
        }
    };

    const stopListening = () => {
        if (recognitionRef.current) {
            recognitionRef.current.stop();
        }

        setListening(false);
    };

    const clearTranscript = () => {
        setTranscript('');
        setError('');
    };

    const confirmEntry = () => {
        if (!transcript.trim()) {
            setError('Please record or enter some information first.');
            return;
        }

        onApply(transcript.trim());
        setTranscript('');
        setError('');
    };

    useEffect(() => {
        return () => {
            if (recognitionRef.current) {
                recognitionRef.current.stop();
            }
        };
    }, []);

    return (
        <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">

            <div className="flex items-center justify-between mb-2">
                <div>
                    <h4 className="text-sm font-semibold text-blue-800">
                        Voice Data Entry
                    </h4>

                    <p className="text-xs text-gray-600">
                        Speak the values for this section.
                    </p>
                </div>

                <span className="text-xs text-blue-600 font-medium">
                    No AI required
                </span>
            </div>

            <div className="flex flex-wrap gap-2 mb-3">

                {!listening ? (
                    <button
                        type="button"
                        onClick={startListening}
                        className="flex items-center gap-2 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700"
                    >
                        <FaMicrophone />
                        Start Recording
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={stopListening}
                        className="flex items-center gap-2 px-3 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700"
                    >
                        <FaMicrophoneSlash />
                        Stop Recording
                    </button>
                )}

                {listening && (
                    <span className="flex items-center gap-2 text-sm text-red-600">
                        <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                        Listening...
                    </span>
                )}
            </div>

            <textarea
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                rows={3}
                placeholder={placeholder}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
            />

            {error && (
                <p className="text-xs text-red-600 mt-2">
                    {error}
                </p>
            )}

            <div className="flex flex-wrap justify-end gap-2 mt-3">

                <button
                    type="button"
                    onClick={clearTranscript}
                    className="px-3 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-100"
                >
                    Clear
                </button>

                <button
                    type="button"
                    onClick={confirmEntry}
                    disabled={!transcript.trim() || listening}
                    className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    Confirm and Populate Fields
                </button>

            </div>
        </div>
    );
};

// ============================================================
// VOICE DATA EXTRACTION
// Uses explicit labels and JavaScript regular expressions.
// ============================================================

const escapeRegex = (value) =>
    String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');


const extractNumber = (text, patterns) => {
    for (const pattern of patterns) {
        const match = text.match(pattern);

        if (match && match[1] !== undefined) {
            return match[1].replace(',', '.');
        }
    }

    return undefined;
};


const extractYesNo = (text, keywords) => {
    for (const keyword of keywords) {
        const escaped = escapeRegex(keyword);

        const match = text.match(
            new RegExp(
                `\\b${escaped}\\s+(yes|no|positive|negative|present|absent)\\b`,
                'i'
            )
        );

        if (match) {
            return [
                'yes',
                'positive',
                'present'
            ].includes(match[1].toLowerCase());
        }
    }

    return undefined;
};


const extractVoiceData = (section, transcript, labTests = []) => {
    const text = transcript.toLowerCase().trim();

    const extracted = {};

    // --------------------------------------------------------
    // DEMOGRAPHY
    // Example: Age 45 years, gender female.
    // --------------------------------------------------------

    if (section === 'demography') {

        const age = extractNumber(text, [
            /\bage\s*(?:is|of)?\s*(\d+(?:\.\d+)?)/i,
            /\b(\d+(?:\.\d+)?)\s*years?\s*old\b/i
        ]);

        if (age !== undefined) {
            extracted.age = age;
        }

        const genderMatch = text.match(
            /\b(?:gender|sex)\s*(?:is)?\s*(male|female)\b/i
        );

        if (genderMatch) {
            extracted.gender = genderMatch[1].toLowerCase();
        } else if (/\bmale\b/i.test(text)) {
            extracted.gender = 'male';
        } else if (/\bfemale\b/i.test(text)) {
            extracted.gender = 'female';
        }
    }


    // --------------------------------------------------------
    // ANTHROPOMETRY
    // Example: Weight 70 kilograms, height 175 centimetres.
    // --------------------------------------------------------

    if (section === 'anthropometry') {

        const weight = extractNumber(text, [
            /\bweight\s*(?:is|of)?\s*(\d+(?:\.\d+)?)/i,
            /\b(\d+(?:\.\d+)?)\s*(?:kg|kilograms?)\b/i
        ]);

        const height = extractNumber(text, [
            /\bheight\s*(?:is|of)?\s*(\d+(?:\.\d+)?)/i,
            /\b(\d+(?:\.\d+)?)\s*(?:cm|centimeters?|centimetres?)\b/i
        ]);

        if (weight !== undefined) {
            extracted.weight = weight;
        }

        if (height !== undefined) {
            extracted.height = height;
        }
    }


    // --------------------------------------------------------
    // VITALS
    // Example: BP 120 over 80, heart rate 80.
    // --------------------------------------------------------

    if (section === 'vitals') {

        const bp = text.match(
            /\b(?:blood pressure|bp)\s*(?:is)?\s*(\d{2,3})\s*(?:\/|over)\s*(\d{2,3})\b/i
        );

        if (bp) {
            extracted.blood_pressure =
                `${bp[1]}/${bp[2]}`;
        }

        const heartRate = extractNumber(text, [
            /\bheart rate\s*(?:is)?\s*(\d+(?:\.\d+)?)/i,
            /\bpulse\s*(?:is)?\s*(\d+(?:\.\d+)?)/i
        ]);

        const respiratoryRate = extractNumber(text, [
            /\brespiratory rate\s*(?:is)?\s*(\d+(?:\.\d+)?)/i,
            /\brespiration rate\s*(?:is)?\s*(\d+(?:\.\d+)?)/i
        ]);

        const temperature = extractNumber(text, [
            /\btemperature\s*(?:is)?\s*(\d+(?:\.\d+)?)/i
        ]);

        const oxygenSaturation = extractNumber(text, [
            /\b(?:oxygen saturation|o2 saturation|spo2)\s*(?:is)?\s*(\d+(?:\.\d+)?)/i
        ]);

        if (heartRate !== undefined) {
            extracted.heart_rate = heartRate;
        }

        if (respiratoryRate !== undefined) {
            extracted.respiratory_rate = respiratoryRate;
        }

        if (temperature !== undefined) {
            extracted.temperature = temperature;
        }

        if (oxygenSaturation !== undefined) {
            extracted.oxygen_saturation = oxygenSaturation;
        }
    }


    // --------------------------------------------------------
    // DIAGNOSIS
    // Example: Diagnosis is hypertension and diabetes.
    // --------------------------------------------------------

    if (section === 'diagnosis') {

        const diagnosisMatch = transcript.match(
            /\b(?:diagnosis|diagnosed with|primary diagnosis|condition)\s*(?:is|of|:)?\s*(.+)$/i
        );

        if (diagnosisMatch) {
            extracted.diagnosis = diagnosisMatch[1]
                .trim()
                .replace(/[.!?]+$/, '');
        }
    }


    // --------------------------------------------------------
    // SPECIAL CONDITIONS
    // Example: Pregnant yes, kidney failure no.
    // --------------------------------------------------------

    if (section === 'special_conditions') {

        const kidneyFailure = extractYesNo(text, [
            'kidney failure',
            'renal impairment',
            'renal failure'
        ]);

        const liverFailure = extractYesNo(text, [
            'liver failure',
            'hepatic impairment',
            'hepatic failure'
        ]);

        const pregnancy = extractYesNo(text, [
            'pregnant',
            'pregnancy'
        ]);

        const lactation = extractYesNo(text, [
            'lactating',
            'breastfeeding',
            'breast feeding'
        ]);

        if (kidneyFailure !== undefined) {
            extracted.kidney_failure = kidneyFailure;
        }

        if (liverFailure !== undefined) {
            extracted.liver_failure = liverFailure;
        }

        if (pregnancy !== undefined) {
            extracted.is_pregnant = pregnancy;
        }

        if (lactation !== undefined) {
            extracted.is_lactating = lactation;
        }

        if (
            pregnancy === true ||
            lactation === true
        ) {
            extracted.gender = 'female';
        }
    }


    // --------------------------------------------------------
    // DYNAMIC LABORATORY TESTS
    // Example: Serum creatinine 1.2, potassium 4.5.
    // --------------------------------------------------------

    if (section === 'labs') {

        labTests.forEach((test) => {

            if (!test.name || !test.key) {
                return;
            }

            // eGFR is calculated by the existing component.
            if (test.key === 'egfr') {
                return;
            }

            const testName = escapeRegex(test.name);

            const testKey = escapeRegex(
                test.key.replace(/_/g, ' ')
            );

            const pattern = new RegExp(
                `(?:\\b${testName}\\b|\\b${testKey}\\b)\\s*(?:is|of|equals|:)?\\s*(-?\\d+(?:\\.\\d+)?)`,
                'i'
            );

            const match = text.match(pattern);

            if (match) {
                extracted[test.key] =
                    match[1].replace(',', '.');
            }
        });
    }

    return extracted;
};

const extractMedicationVoiceData = (transcript) => {
    const text = transcript.trim();
    const extracted = {};

    const patterns = {
        drug_name: /(?:drug name|medication name|medicine name)\s*(?:is|:)?\s*([^,.;]+)/i,
        brand_name: /brand name\s*(?:is|:)?\s*([^,.;]+)/i,
        indication: /indication\s*(?:is|:)?\s*([^,.;]+)/i,
        dose: /dose\s*(?:is|:)?\s*(\d+(?:\.\d+)?)/i,
        unit: /unit\s*(?:is|:)?\s*(mcg|micrograms?|mg|grams?|g|ml|millilitres?|milliliters?|units?)\b/i,
        dosage_form: /(?:dosage form|form)\s*(?:is|:)?\s*(tablet|capsule|injection|solution|suspension|cream|ointment|drops|inhaler|patch|suppository)\b/i,
        route: /route\s*(?:is|:)?\s*(oral|iv|intravenous|im|intramuscular|sc|subcutaneous|topical|inhaled|rectal|sublingual)\b/i,
        frequency: /frequency\s*(?:is|:)?\s*([^,.;]+)/i,
        duration: /duration\s*(?:is|:)?\s*([^,.;]+)/i,
        status: /status\s*(?:is|:)?\s*(active|discontinued|on hold|completed)/i
    };

    Object.entries(patterns).forEach(([field, pattern]) => {
        const match = text.match(pattern);

        if (match?.[1]) {
            extracted[field] = match[1].trim();
        }
    });

    // Normalize selected values
    if (extracted.route) {
        const routes = {
            iv: 'Intravenous',
            intravenous: 'Intravenous',
            im: 'Intramuscular',
            intramuscular: 'Intramuscular',
            sc: 'Subcutaneous',
            subcutaneous: 'Subcutaneous',
            oral: 'Oral',
            topical: 'Topical',
            inhaled: 'Inhaled',
            rectal: 'Rectal',
            sublingual: 'Sublingual'
        };

        extracted.route =
            routes[extracted.route.toLowerCase()] || extracted.route;
    }

    if (extracted.unit) {
        const units = {
            microgram: 'mcg',
            micrograms: 'mcg',
            milligram: 'mg',
            milligrams: 'mg',
            gram: 'g',
            grams: 'g',
            milliliter: 'mL',
            milliliters: 'mL',
            millilitre: 'mL',
            millilitres: 'mL'
        };

        extracted.unit =
            units[extracted.unit.toLowerCase()] || extracted.unit;
    }

    if (extracted.status) {
        const status = extracted.status.toLowerCase();
        extracted.status =
            status === 'on hold' ? 'On Hold' :
            status.charAt(0).toUpperCase() + status.slice(1);
    }

    return extracted;
};

const ClinicalPharmacyTool = () => {
    const navigate = useNavigate();
    const [selectedCategories, setSelectedCategories] = useState([]);
    const [selectedLabSubCategories, setSelectedLabSubCategories] = useState([]);
    const [showAnalysis, setShowAnalysis] = useState(false);
    const [activeTab, setActiveTab] = useState('analysis');
    const [isCategorySelectorOpen, setIsCategorySelectorOpen] = useState(true);

    // ✅ Dynamic lab categories fetched from Supabase
    const [labSubCategories, setLabSubCategories] = useState([]);
    const [labsLoading, setLabsLoading] = useState(false);
    const [labsError, setLabsError] = useState('');

    // State for individual section collapse/expand
    const [expandedSections, setExpandedSections] = useState({
        demography: true,
        anthropometry: true,
        vitals: true,
        labs: true,
        diagnosis: true,
        special_conditions: true,
        medications: true
    });

    // ✅ Get user role from localStorage (same logic as sidebar)
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    const isAdmin = user?.role === 'admin' || user?.role?.includes('admin');
    const isPharmacist = user?.role === 'pharmacist';
    const isPharmacyStudent = user?.role === 'pharmacy_student';
    const isIndividual = !user?.role?.includes('admin') && !user?.company_id;
    const isCompanyUser =
        user?.role === 'company_admin' ||
        user?.role === 'company_user' ||
        user?.account_type === 'company_user';
    const isPharmacistOrStudent =
        (isIndividual && (isPharmacist || isPharmacyStudent)) || isCompanyUser;

    const allCategories = MAIN_CATEGORIES;

    // Tab Data States for PDF
    const [cdssData, setCdssData] = useState([]);
    const [drnData, setDrnData] = useState([]);
    const [planData, setPlanData] = useState([]);
    const [outcomeData, setOutcomeData] = useState([]);
    const [costData, setCostData] = useState([]);

    // Form State
    const [formData, setFormData] = useState({
        age: '',
        gender: '',
        weight: '',
        height: '',
        bsa: '',
        blood_pressure: '',
        heart_rate: '',
        respiratory_rate: '',
        temperature: '',
        oxygen_saturation: '',
        diagnosis: '',
        kidney_failure: false,
        liver_failure: false,
        is_pregnant: false,
        is_lactating: false,
        medications: [],
        labs: {}
    });

    const [medicationVoiceData, setMedicationVoiceData] = useState({
    drug_name: '',
    brand_name: '',
    indication: '',
    dose: '',
    strength: '',
    unit: 'mg',
    dosage_form: 'Tablet',
    route: '',
    frequency: '',
    duration: '',
    start_date: '',
    stop_date: '',
    status: 'Active'
});

const [showMedicationVoicePreview, setShowMedicationVoicePreview] =
    useState(false);

    // ─────────────────────────────────────────────────────────────────────
    // Fetch lab tests from Supabase and group them by category
    // ─────────────────────────────────────────────────────────────────────
    useEffect(() => {
        let cancelled = false;

        const fetchLabTests = async () => {
            setLabsLoading(true);
            setLabsError('');
            try {
                const { data, error } = await supabase
                    .from('lab_tests')
                    .select('*')
                    .eq('is_active', true)
                    .order('category', { ascending: true })
                    .order('name', { ascending: true });

                if (error) throw error;
                if (cancelled) return;

                const grouped = (data || []).reduce((acc, test) => {
                    const catLabel = test.category || 'General';
                    if (!acc[catLabel]) {
                        acc[catLabel] = {
                            id: slugifyLabName(catLabel),
                            label: catLabel,
                            icon: FaVial,
                            tests: []
                        };
                    }
                    acc[catLabel].tests.push({
                        id: test.id,
                        name: test.name,
                        unit: test.unit || '',
                        range_male: test.range_male || '',
                        range_female: test.range_female || '',
                        description: test.description || '',
                        cdss_key: test.cdss_key || null,
                        key: getLabKey(test)
                    });
                    return acc;
                }, {});

                setLabSubCategories(Object.values(grouped));
            } catch (err) {
                console.error('Error fetching lab tests:', err);
                if (!cancelled) setLabsError('Failed to load lab tests. Please try again.');
            } finally {
                if (!cancelled) setLabsLoading(false);
            }
        };

        fetchLabTests();

        return () => {
            cancelled = true;
        };
    }, []);

    // Toggle section expansion
    const toggleSection = (sectionId) => {
        setExpandedSections((prev) => ({
            ...prev,
            [sectionId]: !prev[sectionId]
        }));
    };

    // Calculate BSA using Du Bois method: BSA = 0.007184 × W^0.425 × H^0.725
    const calculateBSA = (weight, height) => {
        if (!weight || !height || weight <= 0 || height <= 0) return '';
        const w = parseFloat(weight);
        const h = parseFloat(height);
        const bsa = 0.007184 * Math.pow(w, 0.425) * Math.pow(h, 0.725);
        return bsa.toFixed(2);
    };

    // Calculate eGFR using 2021 CKD-EPI creatinine formula
    const calculateEGFR = (creatinine, age, gender) => {
        if (!creatinine || !age || !gender || creatinine <= 0 || age <= 0) return '';

        const scr = parseFloat(creatinine);
        const ageNum = parseFloat(age);
        const isFemale = gender.toLowerCase() === 'female';

        const kappa = isFemale ? 0.7 : 0.9;
        const alpha = isFemale ? -0.241 : -0.302;
        const sexFactor = isFemale ? 1.012 : 1.0;

        const minRatio = Math.min(scr / kappa, 1);
        const maxRatio = Math.max(scr / kappa, 1);

        const egfr =
            142 *
            Math.pow(minRatio, alpha) *
            Math.pow(maxRatio, -1.2) *
            Math.pow(0.9938, ageNum) *
            sexFactor;

        return Math.round(egfr).toString();
    };

    // Auto-calculate BSA
    useEffect(() => {
        if (formData.weight && formData.height) {
            const weight = parseFloat(formData.weight);
            const height = parseFloat(formData.height);

            if (weight > 0 && height > 0) {
                const calculatedBSA = calculateBSA(weight, height);
                if (formData.bsa !== calculatedBSA) {
                    setFormData((prev) => ({ ...prev, bsa: calculatedBSA }));
                }
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [formData.weight, formData.height]);

    // Auto-calculate eGFR when creatinine, age, or gender changes
    useEffect(() => {
        const creatinine = formData.labs?.serum_creatinine;
        const age = formData.age;
        const gender = formData.gender;

        const hasRequiredFields =
            creatinine &&
            age &&
            gender &&
            parseFloat(creatinine) > 0 &&
            parseFloat(age) > 0;

        if (hasRequiredFields) {
            const calculatedEGFR = calculateEGFR(creatinine, age, gender);
            if (formData.labs?.egfr !== calculatedEGFR) {
                setFormData((prev) => ({
                    ...prev,
                    labs: { ...prev.labs, egfr: calculatedEGFR }
                }));
            }
        } else {
            if (formData.labs?.egfr !== '') {
                setFormData((prev) => ({
                    ...prev,
                    labs: { ...prev.labs, egfr: '' }
                }));
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [formData.labs?.serum_creatinine, formData.age, formData.gender]);

    const handleCategoryToggle = (categoryId) => {
        if (selectedCategories.includes(categoryId)) {
            setSelectedCategories(selectedCategories.filter((id) => id !== categoryId));
            if (categoryId === 'labs') {
                setSelectedLabSubCategories([]);
            }
        } else {
            setSelectedCategories([...selectedCategories, categoryId]);
            if (categoryId === 'medications' && formData.medications.length === 0) {
                setFormData((prev) => ({
                    ...prev,
                    medications: [
                        {
                            drug_name: '',
                            brand_name: '',
                            indication: '',
                            dose: '',
                            strength: '',
                            unit: 'mg',
                            dosage_form: 'Tablet',
                            route: '',
                            frequency: '',
                            duration: '',
                            start_date: '',
                            stop_date: '',
                            status: 'Active'
                        }
                    ]
                }));
            }
        }
    };

    const handleLabSubCategoryToggle = (subCategoryId) => {
        if (selectedLabSubCategories.includes(subCategoryId)) {
            setSelectedLabSubCategories(
                selectedLabSubCategories.filter((id) => id !== subCategoryId)
            );
        } else {
            setSelectedLabSubCategories([...selectedLabSubCategories, subCategoryId]);
        }
    };

    const handleInputChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData({
            ...formData,
            [name]: type === 'checkbox' ? checked : value
        });
    };

    const handleLabChange = (e) => {
        const { name, value } = e.target;
        setFormData({
            ...formData,
            labs: {
                ...formData.labs,
                [name]: value
            }
        });
    };

    // ============================================================
    // APPLY VOICE DATA TO EXISTING FORM
    // ============================================================
    
    const applyVoiceEntry = (section, transcript) => {
    
        // Get every configured laboratory test.
        const allLabTests = labSubCategories.flatMap(
            (category) => category.tests
        );
    
        // Extract values according to the active section.
        const extracted = extractVoiceData(
            section,
            transcript,
            allLabTests
        );
    
        if (Object.keys(extracted).length === 0) {
            alert(
                'No recognizable labelled values were found. Please check your wording and try again.'
            );
            return;
        }
    
        // Apply the extracted values without replacing other fields.
        setFormData((previous) => {
    
            const patch = section === 'labs'
                ? {
                    labs: {
                        ...previous.labs,
                        ...extracted
                    }
                }
                : extracted;
    
            return {
                ...previous,
                ...patch,
    
                // Pregnancy and lactation imply female gender
                // only when explicitly confirmed as present.
                ...(
                    extracted.is_pregnant === true ||
                    extracted.is_lactating === true
                        ? { gender: 'female' }
                        : {}
                )
            };
        });
    
        // Make sure the relevant category is selected.
        setSelectedCategories((previous) =>
            previous.includes(section)
                ? previous
                : [...previous, section]
        );
    
        // Expand the section so the user can review the values.
        setExpandedSections((previous) => ({
            ...previous,
            [section]: true
        }));
    
        // Automatically select laboratory categories containing
        // the tests that were recognized.
        if (section === 'labs') {
    
            const matchedKeys = Object.keys(extracted);
    
            const matchedCategories = labSubCategories
                .filter((category) =>
                    category.tests.some((test) =>
                        matchedKeys.includes(test.key)
                    )
                )
                .map((category) => category.id);
    
            setSelectedLabSubCategories((previous) =>
                Array.from(
                    new Set([...previous, ...matchedCategories])
                )
            );
        }
    };

    // Medication handlers
    const addMedication = () => {
        setFormData({
            ...formData,
            medications: [
                ...formData.medications,
                {
                    drug_name: '',
                    brand_name: '',
                    indication: '',
                    dose: '',
                    strength: '',
                    unit: '',
                    dosage_form: 'Tablet',
                    route: '',
                    frequency: '',
                    duration: '',
                    start_date: '',
                    stop_date: '',
                    status: 'Active'
                }
            ]
        });
    };

    const updateMedication = (index, field, value) => {
        const newMeds = [...formData.medications];
        newMeds[index][field] = value;
        setFormData({ ...formData, medications: newMeds });
    };

    const applyMedicationVoiceEntry = (transcript) => {
    const extracted = extractMedicationVoiceData(transcript);

    if (!extracted.drug_name) {
        alert(
            'Medication name was not recognized. Please use the label "Drug name" and try again.'
        );
        return;
    }

    setMedicationVoiceData((previous) => ({
        ...previous,
        ...extracted
    }));

    setShowMedicationVoicePreview(true);
};

    const confirmMedicationVoiceEntry = () => {
    if (!medicationVoiceData.drug_name.trim()) {
        alert('Please enter the medication name.');
        return;
    }

    // Use your existing medication addition function
    addMedication();

    // Populate the newly created medication with reviewed values
    setFormData((previous) => {
        const medications = [...previous.medications];

        if (medications.length === 0) return previous;

        medications[medications.length - 1] = {
            ...medications[medications.length - 1],
            ...medicationVoiceData
        };

        return {
            ...previous,
            medications
        };
    });

    setMedicationVoiceData({
        drug_name: '',
        brand_name: '',
        indication: '',
        dose: '',
        strength: '',
        unit: 'mg',
        dosage_form: 'Tablet',
        route: '',
        frequency: '',
        duration: '',
        start_date: '',
        stop_date: '',
        status: 'Active'
    });

    setShowMedicationVoicePreview(false);
};
    
    const removeMedication = (index) => {
        const newMeds = formData.medications.filter((_, i) => i !== index);
        setFormData({ ...formData, medications: newMeds });
    };

    const handleRunAnalysis = () => {
        setShowAnalysis(true);
        setActiveTab('analysis');
    };

    const sessionId = useMemo(
        () => 'TEMP-' + Math.floor(Math.random() * 10000),
        []
    );

    // Construct patientData object for CDSSDisplay
    const constructedPatientData = useMemo(
        () => ({
            id: sessionId,
            full_name: 'Individual Review',
            age: formData.age,
            gender: formData.gender,
            is_pregnant: formData.is_pregnant,
            is_lactating: formData.is_lactating,
            vitals: {
                weight: formData.weight,
                height: formData.height,
                bsa: formData.bsa,
                blood_pressure: formData.blood_pressure,
                heart_rate: formData.heart_rate,
                respiratory_rate: formData.respiratory_rate,
                temperature: formData.temperature,
                oxygen_saturation: formData.oxygen_saturation
            },
            labs: {
                ...formData.labs
            },
            medication_history: formData.medications,
            allergies: [],
            diagnosis:
                [
                    formData.diagnosis,
                    formData.kidney_failure ? 'Kidney Failure' : '',
                    formData.liver_failure ? 'Liver Failure' : ''
                ]
                    .filter(Boolean)
                    .join(', ') || 'None provided'
        }),
        [formData, sessionId]
    );

    const generateFullPDF = async () => {
        try {
            const { default: jsPDF } = await import('jspdf');
            const { default: autoTable } = await import('jspdf-autotable');

            const doc = jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });

            doc.setFillColor(37, 99, 235);
            doc.rect(0, 0, 210, 40, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(22);
            doc.setFont('helvetica', 'bold');
            doc.text('MEDICATION REVIEW REPORT', 15, 20);
            doc.setFontSize(10);
            doc.setFont('helvetica', 'normal');
            doc.text(`Generated on: ${new Date().toLocaleString()}`, 15, 30);

            let currentY = 50;

            doc.setTextColor(31, 41, 55);
            doc.setFontSize(14);
            doc.setFont('helvetica', 'bold');
            doc.text('Case Reviewed', 15, currentY);
            doc.line(15, currentY + 2, 195, currentY + 2);

            autoTable(doc, {
                startY: currentY + 5,
                body: [
                    [
                        'Age & Gender:',
                        `${formData.age || 'N/A'} - ${formData.gender || 'N/A'}`
                    ],
                    [
                        'Vitals:',
                        `Weight: ${formData.weight || '-'} kg, BSA: ${
                            formData.bsa || '-'
                        } m², BP: ${formData.blood_pressure || '-'}`
                    ],
                    ['Diagnosis:', constructedPatientData.diagnosis]
                ],
                theme: 'plain',
                styles: { fontSize: 10, cellPadding: 2 }
            });
            currentY = doc.lastAutoTable.finalY + 10;

            // CDSS Findings
            if (currentY > 250) {
                doc.addPage();
                currentY = 20;
            }
            doc.setFontSize(14);
            doc.setFont('helvetica', 'bold');
            doc.text('Medication Review Findings', 15, currentY);

            if (cdssData && cdssData.length > 0) {
                const alertRows = cdssData.map((alert, index) => {
                    const isClient =
                        localStorage.getItem('userRole') === 'healthcare_client' ||
                        localStorage.getItem('pharmacare_userRole') === 'healthcare_client';
                    const finding = isClient
                        ? alert.client_message || alert.message
                        : alert.professional_message || alert.message;
                    const recommendation =
                        (isClient
                            ? alert.client_recommendation || alert.details
                            : alert.professional_recommendation || alert.details) ||
                        'Review clinical guidelines';
                    return [index + 1, finding, recommendation];
                });

                autoTable(doc, {
                    startY: currentY + 5,
                    head: [['#', 'Finding', 'Evidence Recommendation']],
                    body: alertRows,
                    theme: 'grid',
                    headStyles: { fillColor: [220, 38, 38] },
                    styles: { fontSize: 8, cellPadding: 3 },
                    columnStyles: {
                        0: { width: 10 },
                        1: { width: 80 },
                        2: { width: 90 }
                    }
                });
                currentY = doc.lastAutoTable.finalY + 10;
            } else {
                doc.setFontSize(10);
                doc.setFont('helvetica', 'normal');
                doc.setTextColor(21, 128, 61);
                doc.text(
                    'No drug-related problems detected based on current analysis.',
                    15,
                    currentY + 7
                );
                currentY += 15;
            }

            // Current Medications
            if (formData.medications.length > 0) {
                if (currentY > 250) {
                    doc.addPage();
                    currentY = 20;
                }
                doc.setFontSize(14);
                doc.setFont('helvetica', 'bold');
                doc.setTextColor(31, 41, 55);
                doc.text('Current Medications', 15, currentY);
                autoTable(doc, {
                    startY: currentY + 5,
                    head: [['#', 'Drug Name', 'Dose']],
                    body: formData.medications.map((m, i) => [
                        i + 1,
                        m.drug_name,
                        m.dose
                    ]),
                    theme: 'grid',
                    headStyles: { fillColor: [107, 114, 128] }
                });
                currentY = doc.lastAutoTable.finalY + 10;
            }

            // DRN Assessment
            if (isPharmacistOrStudent && drnData && drnData.length > 0) {
                if (currentY > 250) {
                    doc.addPage();
                    currentY = 20;
                }
                doc.setFontSize(14);
                doc.setFont('helvetica', 'bold');
                doc.text('DRN Assessment', 15, currentY);
                autoTable(doc, {
                    startY: currentY + 5,
                    head: [['Category', 'DTP Type', 'Severity', 'Status']],
                    body: drnData.map((d) => [
                        d.category,
                        d.dtp_type,
                        d.severity,
                        d.status
                    ]),
                    theme: 'grid',
                    headStyles: { fillColor: [37, 99, 235] }
                });
                currentY = doc.lastAutoTable.finalY + 10;
            }

            // Pharmacy Plan
            if (isPharmacistOrStudent && planData && planData.length > 0) {
                if (currentY > 250) {
                    doc.addPage();
                    currentY = 20;
                }
                doc.setFontSize(14);
                doc.setFont('helvetica', 'bold');
                doc.text('Pharmacy Plan & Assessment', 15, currentY);
                autoTable(doc, {
                    startY: currentY + 5,
                    head: [['Goals/Assessment', 'Plan Notes', 'Follow Up']],
                    body: planData.map((p) => [
                        p.goals || '-',
                        p.notes || '-',
                        p.follow_up || 'None'
                    ]),
                    theme: 'grid',
                    headStyles: { fillColor: [16, 185, 129] }
                });
                currentY = doc.lastAutoTable.finalY + 10;
            }

            // Outcome
            if (isPharmacistOrStudent && outcomeData && outcomeData.length > 0) {
                if (currentY > 250) {
                    doc.addPage();
                    currentY = 20;
                }
                doc.setFontSize(14);
                doc.setFont('helvetica', 'bold');
                doc.text('Patient Outcome', 15, currentY);
                autoTable(doc, {
                    startY: currentY + 5,
                    head: [['Status', 'Notes']],
                    body: outcomeData.map((o) => [
                        o.outcome_status || '-',
                        o.notes || '-'
                    ]),
                    theme: 'grid',
                    headStyles: { fillColor: [245, 158, 11] }
                });
                currentY = doc.lastAutoTable.finalY + 10;
            }

            // Cost
            if (isPharmacistOrStudent && costData && costData.length > 0) {
                if (currentY > 250) {
                    doc.addPage();
                    currentY = 20;
                }
                doc.setFontSize(14);
                doc.setFont('helvetica', 'bold');
                doc.text('Cost Analysis', 15, currentY);
                autoTable(doc, {
                    startY: currentY + 5,
                    head: [['Type', 'Category', 'Amount', 'Description']],
                    body: costData.map((c) => [
                        c.type,
                        c.category,
                        `${c.amount} ETB`,
                        c.description || '-'
                    ]),
                    theme: 'grid',
                    headStyles: { fillColor: [239, 68, 68] }
                });
            }

            const pageCount = doc.internal.getNumberOfPages();
            for (let i = 1; i <= pageCount; i++) {
                doc.setPage(i);
                doc.setFontSize(8);
                doc.setTextColor(156, 163, 175);
                doc.text(
                    'DISCLAIMER: This clinical analysis report only gives information & it cannot replace the decision of a health professional.',
                    15,
                    285
                );
                doc.text(`Page ${i} of ${pageCount}`, 180, 285);
            }

            doc.save(
                `Comprehensive_Report_${new Date().toISOString().split('T')[0]}.pdf`
            );
        } catch (error) {
            console.error('PDF Generation Error:', error);
            alert('PDF generation failed. Please check console.');
        }
    };

    // ─────────────────────────────────────────────────────────────────────
    // ANALYSIS RESULTS VIEW
    // ─────────────────────────────────────────────────────────────────────
    if (showAnalysis) {
        return (
            <div className="min-h-screen bg-gray-50 p-4 md:p-6 animate-in fade-in duration-500">
                <div className="max-w-6xl mx-auto">
                    <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-4">
                            <button
                                onClick={() => setShowAnalysis(false)}
                                className="bg-white p-2.5 rounded-lg shadow-sm hover:bg-gray-100 transition-colors text-gray-600 border border-gray-100"
                            >
                                <FaArrowLeft />
                            </button>
                            <h1 className="text-2xl font-bold text-gray-800">
                                Clinical Analysis Results
                            </h1>
                        </div>
                        <button
                            onClick={generateFullPDF}
                            className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-all text-sm"
                        >
                            <FaNotesMedical /> Download Report
                        </button>
                    </div>

                    <div className="flex overflow-x-auto gap-2 mb-6 bg-white p-2 rounded-xl shadow-sm hide-scrollbar">
                        <button
                            onClick={() => setActiveTab('analysis')}
                            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg whitespace-nowrap transition-all ${
                                activeTab === 'analysis'
                                    ? 'bg-blue-600 text-white shadow-md font-medium'
                                    : 'text-gray-600 hover:bg-gray-50'
                            }`}
                        >
                            <FaUserShield /> Medication Review
                        </button>

                        {(isPharmacistOrStudent || isAdmin) && (
                            <button
                                onClick={() => setActiveTab('drn')}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg whitespace-nowrap transition-all ${
                                    activeTab === 'drn'
                                        ? 'bg-blue-600 text-white shadow-md font-medium'
                                        : 'text-gray-600 hover:bg-gray-50'
                                }`}
                            >
                                <FaRobot /> DRN Assessment
                            </button>
                        )}

                        {(isPharmacistOrStudent || isAdmin) && (
                            <button
                                onClick={() => setActiveTab('plan')}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg whitespace-nowrap transition-all ${
                                    activeTab === 'plan'
                                        ? 'bg-blue-600 text-white shadow-md font-medium'
                                        : 'text-gray-600 hover:bg-gray-50'
                                }`}
                            >
                                <FaFileMedical /> Ph-Asst & Plan
                            </button>
                        )}

                        {(isPharmacistOrStudent || isAdmin) && (
                            <button
                                onClick={() => setActiveTab('outcome')}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg whitespace-nowrap transition-all ${
                                    activeTab === 'outcome'
                                        ? 'bg-blue-600 text-white shadow-md font-medium'
                                        : 'text-gray-600 hover:bg-gray-50'
                                }`}
                            >
                                <FaChartLine /> Outcome
                            </button>
                        )}

                        {(isPharmacistOrStudent || isAdmin) && (
                            <button
                                onClick={() => setActiveTab('cost')}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg whitespace-nowrap transition-all ${
                                    activeTab === 'cost'
                                        ? 'bg-blue-600 text-white shadow-md font-medium'
                                        : 'text-gray-600 hover:bg-gray-50'
                                }`}
                            >
                                <FaMoneyBillWave /> Cost
                            </button>
                        )}
                    </div>

                    <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                        <div className={activeTab === 'analysis' ? 'block' : 'hidden'}>
                            <CDSSDisplay
                                patientData={constructedPatientData}
                                onBack={() => setShowAnalysis(false)}
                                onDataChange={(data) => setCdssData(data)}
                            />
                        </div>

                        {(isPharmacistOrStudent || isAdmin) && (
                            <div className={activeTab === 'drn' ? 'block' : 'hidden'}>
                                <DRNAssessment
                                    patientCode={constructedPatientData.id}
                                    patientData={constructedPatientData}
                                    medicationHistory={constructedPatientData.medication_history}
                                    standalone={true}
                                    onDataChange={(data) => setDrnData(data)}
                                />
                            </div>
                        )}

                        {(isPharmacistOrStudent || isAdmin) && (
                            <div className={activeTab === 'plan' ? 'block' : 'hidden'}>
                                <PhAssistPlan
                                    patientCode={constructedPatientData.id}
                                    patientData={constructedPatientData}
                                    standalone={true}
                                    onDataChange={(data) => setPlanData(data)}
                                />
                            </div>
                        )}

                        {(isPharmacistOrStudent || isAdmin) && (
                            <div className={activeTab === 'outcome' ? 'block' : 'hidden'}>
                                <PatientOutcome
                                    patientCode={constructedPatientData.id}
                                    patientData={constructedPatientData}
                                    standalone={true}
                                    onDataChange={(data) => setOutcomeData(data)}
                                />
                            </div>
                        )}

                        {(isPharmacistOrStudent || isAdmin) && (
                            <div className={activeTab === 'cost' ? 'block' : 'hidden'}>
                                <CostSection
                                    patientCode={constructedPatientData.id}
                                    patientData={constructedPatientData}
                                    standalone={true}
                                    onDataChange={(data) => setCostData(data)}
                                />
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // ─────────────────────────────────────────────────────────────────────
    // DATA ENTRY VIEW
    // ─────────────────────────────────────────────────────────────────────
    return (
        <div className="min-h-screen bg-gray-50 p-4 md:p-6">
            <div className="max-w-6xl mx-auto">
                <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate(-1)}
                            className="bg-white p-2.5 rounded-lg shadow-sm hover:bg-gray-100 transition-colors text-gray-600 border border-gray-100"
                        >
                            <FaArrowLeft />
                        </button>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-bold text-gray-800">
                                Clinical Pharmacy Tool
                            </h1>
                            <p className="text-gray-600">
                                Fill the data for medication review to run clinical analysis
                            </p>
                        </div>
                    </div>
                </div>

                {/* Category Selector */}
                <div className="bg-white rounded-xl shadow-sm p-4 mb-6 border border-gray-100">
                    <button
                        onClick={() => setIsCategorySelectorOpen(!isCategorySelectorOpen)}
                        className="flex items-center justify-between w-full text-left"
                    >
                        <div className="flex items-center gap-2">
                            <h2 className="text-md font-semibold text-gray-800">
                                Which data are you going to fill for the medication review?
                            </h2>
                            <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                                {selectedCategories.length} selected
                            </span>
                        </div>
                        <div className="flex items-center gap-2 text-blue-600">
                            <span className="text-sm font-medium">
                                {isCategorySelectorOpen ? 'Hide' : 'Show'}
                            </span>
                            {isCategorySelectorOpen ? <FaChevronDown /> : <FaChevronRight />}
                        </div>
                    </button>

                    {isCategorySelectorOpen && (
                        <div className="mt-4 pt-4 border-t border-gray-100">
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                                {allCategories.map((category) => {
                                    const isSelected = selectedCategories.includes(category.id);
                                    return (
                                        <div
                                            key={category.id}
                                            onClick={() => handleCategoryToggle(category.id)}
                                            className={`flex items-center gap-2 p-3 rounded-lg border-2 cursor-pointer transition-all ${
                                                isSelected
                                                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                                                    : 'border-gray-200 hover:border-blue-200 text-gray-600'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => {}}
                                                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500 pointer-events-none"
                                            />
                                            <category.icon
                                                className={isSelected ? 'text-blue-500' : 'text-gray-400'}
                                                size={14}
                                            />
                                            <span className="font-medium text-sm">
                                                {category.label}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                {selectedCategories.length > 0 && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* LEFT COLUMN */}
                        <div className="space-y-6">
                            {/* Demography */}
                            {selectedCategories.includes('demography') && (
                                <div className="bg-white rounded-xl shadow-sm border-l-4 border-blue-500 overflow-hidden">
                                    <button
                                        onClick={() => toggleSection('demography')}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
                                    >
                                        <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                            <FaUser className="text-blue-500" /> Demography
                                        </h3>
                                        <div className="text-gray-400">
                                            {expandedSections.demography ? (
                                                <FaChevronDown />
                                            ) : (
                                                <FaChevronRight />
                                            )}
                                        </div>
                                    </button>
                                    {expandedSections.demography && (
                                        <div className="p-4 pt-0">
                                            <VoiceEntry
                                                onApply={(transcript) =>
                                                    applyVoiceEntry('demography', transcript)
                                                }
                                                placeholder="Example: Age 45 years, gender female."
                                            />
                                            <div className="grid grid-cols-1 gap-4">
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        Age (Years)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        name="age"
                                                        value={formData.age}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                                        placeholder="e.g. 45"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        Gender
                                                    </label>
                                                    <select
                                                        name="gender"
                                                        value={formData.gender}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                                    >
                                                        <option value="">Select Gender</option>
                                                        <option value="male">Male</option>
                                                        <option value="female">Female</option>
                                                    </select>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Anthropometry */}
                            {selectedCategories.includes('anthropometry') && (
                                <div className="bg-white rounded-xl shadow-sm border-l-4 border-green-500 overflow-hidden">
                                    <button
                                        onClick={() => toggleSection('anthropometry')}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
                                    >
                                        <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                            <FaWeight className="text-green-500" /> Anthropometry
                                        </h3>
                                        <div className="text-gray-400">
                                            {expandedSections.anthropometry ? (
                                                <FaChevronDown />
                                            ) : (
                                                <FaChevronRight />
                                            )}
                                        </div>
                                    </button>
                                    {expandedSections.anthropometry && (
                                        <div className="p-4 pt-0">
                                            <VoiceEntry
                                                onApply={(transcript) =>
                                                    applyVoiceEntry('anthropometry', transcript)
                                                }
                                                placeholder="Example: Weight 70 kilograms, height 175 centimetres."
                                            />
                                            <div className="grid grid-cols-1 gap-4">
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        Weight (kg)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        name="weight"
                                                        value={formData.weight}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                                                        placeholder="e.g. 70"
                                                        step="0.1"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        Height (cm)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        name="height"
                                                        value={formData.height}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                                                        placeholder="e.g. 175"
                                                        step="0.1"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        BSA (m²)
                                                        <span className="text-xs text-gray-500 ml-1">
                                                            (auto-calculated)
                                                        </span>
                                                    </label>
                                                    <input
                                                        type="number"
                                                        name="bsa"
                                                        value={formData.bsa}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg bg-gray-100 cursor-not-allowed focus:ring-2 focus:ring-blue-500"
                                                        placeholder="Auto-calculated"
                                                        step="0.01"
                                                        readOnly
                                                    />
                                                    <p className="text-xs text-gray-500 mt-1">
                                                        Du Bois method: BSA = 0.007184 × W^0.425 × H^0.725
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Labs - Dynamic from Supabase */}
                            {selectedCategories.includes('labs') && (
                                <div className="bg-white rounded-xl shadow-sm border-l-4 border-yellow-500 overflow-hidden">
                                    <button
                                        onClick={() => toggleSection('labs')}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
                                    >
                                        <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                            <FaVial className="text-yellow-500" /> Labs / Dx Tests
                                        </h3>
                                        <div className="text-gray-400">
                                            {expandedSections.labs ? <FaChevronDown /> : <FaChevronRight />}
                                        </div>
                                    </button>
                                    {expandedSections.labs && (
                                        <div className="p-4 pt-0">
                                            <VoiceEntry
                                                onApply={(transcript) =>
                                                    applyVoiceEntry('labs', transcript)
                                                }
                                                placeholder="Example: Serum creatinine 1.2, potassium 4.5, haemoglobin 13."
                                            />
                                            {/* Loading / Error states */}
                                            {labsLoading && (
                                                <div className="flex items-center justify-center py-8 text-gray-500">
                                                    <FaSpinner className="animate-spin mr-2 text-yellow-500" />
                                                    Loading lab tests...
                                                </div>
                                            )}

                                            {labsError && !labsLoading && (
                                                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm mb-4">
                                                    <FaExclamationTriangle />
                                                    <span>{labsError}</span>
                                                </div>
                                            )}

                                            {!labsLoading && !labsError && labSubCategories.length === 0 && (
                                                <div className="text-center py-6 text-gray-500 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                                                    No lab tests configured. Please add them in Lab Settings.
                                                </div>
                                            )}

                                            {!labsLoading && !labsError && labSubCategories.length > 0 && (
                                                <>
                                                    {/* Sub-category selection */}
                                                    <div className="mb-4">
                                                        <p className="text-sm text-gray-600 mb-2">
                                                            Select which lab test categories you want to fill:
                                                        </p>
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                            {labSubCategories.map((subCat) => (
                                                                <label
                                                                    key={subCat.id}
                                                                    className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-all ${
                                                                        selectedLabSubCategories.includes(subCat.id)
                                                                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                                                                            : 'border-gray-200 hover:border-blue-200 text-gray-600'
                                                                    }`}
                                                                >
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={selectedLabSubCategories.includes(subCat.id)}
                                                                        onChange={() => handleLabSubCategoryToggle(subCat.id)}
                                                                        className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                                                                    />
                                                                    <span className="text-sm font-medium">
                                                                        {subCat.label}
                                                                    </span>
                                                                    <span className="ml-auto text-[10px] text-gray-400 bg-white px-1.5 py-0.5 rounded-full border border-gray-200">
                                                                        {subCat.tests.length}
                                                                    </span>
                                                                </label>
                                                            ))}
                                                        </div>
                                                    </div>

                                                    {/* Show selected lab categories */}
                                                    <div className="space-y-6">
                                                        {labSubCategories
                                                            .filter((subCat) =>
                                                                selectedLabSubCategories.includes(subCat.id)
                                                            )
                                                            .map((labCategory) => (
                                                                <div
                                                                    key={labCategory.id}
                                                                    className="bg-blue-50 rounded-lg p-4 border border-blue-200"
                                                                >
                                                                    <h4 className="text-md font-semibold text-gray-700 mb-3">
                                                                        {labCategory.label}
                                                                    </h4>
                                                                    <div className="grid grid-cols-2 gap-3">
                                                                        {labCategory.tests.map((test) => {
                                                                            const key = test.key;
                                                                            const isEGFR = key === 'egfr';
                                                                            const isCreatinine =
                                                                                key === 'serum_creatinine';
                                                                            const hasRequiredFields =
                                                                                formData.age &&
                                                                                formData.gender &&
                                                                                formData.labs?.serum_creatinine &&
                                                                                parseFloat(formData.age) > 0 &&
                                                                                parseFloat(
                                                                                    formData.labs.serum_creatinine
                                                                                ) > 0;

                                                                            // Reference range hint (gender-aware)
                                                                            const refRange =
                                                                                formData.gender === 'female'
                                                                                    ? test.range_female
                                                                                    : formData.gender === 'male'
                                                                                    ? test.range_male
                                                                                    : test.range_male || test.range_female;

                                                                            return (
                                                                                <div key={key}>
                                                                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                                                                        {test.name}{' '}
                                                                                        {test.unit
                                                                                            ? `(${test.unit})`
                                                                                            : ''}
                                                                                    </label>
                                                                                    <input
                                                                                        type="number"
                                                                                        step="any"
                                                                                        name={key}
                                                                                        value={
                                                                                            formData.labs[key] || ''
                                                                                        }
                                                                                        onChange={handleLabChange}
                                                                                        className={`w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 ${
                                                                                            isEGFR
                                                                                                ? 'bg-gray-100 cursor-not-allowed'
                                                                                                : ''
                                                                                        }`}
                                                                                        readOnly={isEGFR}
                                                                                        placeholder={
                                                                                            isEGFR &&
                                                                                            !hasRequiredFields
                                                                                                ? 'Fill Age, Gender & Creatinine'
                                                                                                : ''
                                                                                        }
                                                                                    />
                                                                                    {refRange && (
                                                                                        <p className="text-[10px] text-gray-500 mt-0.5">
                                                                                            Ref: {refRange}
                                                                                        </p>
                                                                                    )}
                                                                                    {isEGFR &&
                                                                                        formData.labs.egfr &&
                                                                                        hasRequiredFields && (
                                                                                            <p className="text-xs text-blue-600 mt-1">
                                                                                                Auto-calculated
                                                                                                (2021 CKD-EPI)
                                                                                            </p>
                                                                                        )}
                                                                                    {isCreatinine &&
                                                                                        !formData.age && (
                                                                                            <p className="text-[10px] text-orange-500 mt-0.5">
                                                                                                Fill Age & Gender to
                                                                                                auto-calc eGFR
                                                                                            </p>
                                                                                        )}
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            ))}

                                                        {selectedLabSubCategories.length === 0 && (
                                                            <div className="text-center py-4 text-gray-500 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                                                                Please select at least one lab test
                                                                category from above.
                                                            </div>
                                                        )}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* RIGHT COLUMN */}
                        <div className="space-y-6">
                            {/* Vitals */}
                            {selectedCategories.includes('vitals') && (
                                <div className="bg-white rounded-xl shadow-sm border-l-4 border-red-500 overflow-hidden">
                                    <button
                                        onClick={() => toggleSection('vitals')}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
                                    >
                                        <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                            <FaHeartbeat className="text-red-500" /> Vitals
                                        </h3>
                                        <div className="text-gray-400">
                                            {expandedSections.vitals ? (
                                                <FaChevronDown />
                                            ) : (
                                                <FaChevronRight />
                                            )}
                                        </div>
                                    </button>
                                    {expandedSections.vitals && (
                                        <div className="p-4 pt-0">
                                            <VoiceEntry
                                                onApply={(transcript) =>
                                                    applyVoiceEntry('vitals', transcript)
                                                }
                                                placeholder="Example: Blood pressure 120 over 80, heart rate 80, respiratory rate 18, temperature 37, oxygen saturation 98."
                                            />
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        Blood Pressure (mmHg)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        name="blood_pressure"
                                                        value={formData.blood_pressure}
                                                        onChange={handleInputChange}
                                                        placeholder="120/80"
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        Heart Rate (bpm)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        name="heart_rate"
                                                        value={formData.heart_rate}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        Respiratory Rate
                                                    </label>
                                                    <input
                                                        type="number"
                                                        name="respiratory_rate"
                                                        value={formData.respiratory_rate}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        Temperature (°C)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        step="0.1"
                                                        name="temperature"
                                                        value={formData.temperature}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                                        O2 Saturation (%)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        name="oxygen_saturation"
                                                        value={formData.oxygen_saturation}
                                                        onChange={handleInputChange}
                                                        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Diagnosis */}
                            {selectedCategories.includes('diagnosis') && (
                                <div className="bg-white rounded-xl shadow-sm border-l-4 border-indigo-500 overflow-hidden">
                                    <button
                                        onClick={() => toggleSection('diagnosis')}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
                                    >
                                        <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                            <FaNotesMedical className="text-indigo-500" /> Diagnosis
                                        </h3>
                                        <div className="text-gray-400">
                                            {expandedSections.diagnosis ? (
                                                <FaChevronDown />
                                            ) : (
                                                <FaChevronRight />
                                            )}
                                        </div>
                                    </button>
                                    {expandedSections.diagnosis && (
                                        <div className="p-4 pt-0">
                                            <VoiceEntry
                                                onApply={(transcript) =>
                                                    applyVoiceEntry('diagnosis', transcript)
                                                }
                                                placeholder="Example: Diagnosis is hypertension and type 2 diabetes."
                                            />
                                            <div>
                                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                                    Primary/Secondary Diagnosis
                                                </label>
                                                <textarea
                                                    name="diagnosis"
                                                    value={formData.diagnosis}
                                                    onChange={handleInputChange}
                                                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 h-24"
                                                    placeholder="e.g. Hypertension, Type 2 Diabetes"
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Special Conditions */}
                            {selectedCategories.includes('special_conditions') && (
                                <div className="bg-white rounded-xl shadow-sm border-l-4 border-orange-500 overflow-hidden">
                                    <button
                                        onClick={() => toggleSection('special_conditions')}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
                                    >
                                        <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                            <FaExclamationCircle className="text-orange-500" /> Special
                                            Conditions
                                        </h3>
                                        <div className="text-gray-400">
                                            {expandedSections.special_conditions ? (
                                                <FaChevronDown />
                                            ) : (
                                                <FaChevronRight />
                                            )}
                                        </div>
                                    </button>
                                    {expandedSections.special_conditions && (
                                        <div className="p-4 pt-0">
                                            <VoiceEntry
                                                onApply={(transcript) =>
                                                    applyVoiceEntry('special_conditions', transcript)
                                                }
                                                placeholder="Example: Kidney failure yes, liver failure no, pregnant no, lactating no."
                                            />
                                            <div className="grid grid-cols-1 gap-3">
                                                <label className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50">
                                                    <input
                                                        type="checkbox"
                                                        name="kidney_failure"
                                                        checked={formData.kidney_failure}
                                                        onChange={handleInputChange}
                                                        className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
                                                    />
                                                    <span className="font-medium text-gray-700">
                                                        Kidney Failure / Impaired Renal Function
                                                    </span>
                                                </label>
                                                <label className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50">
                                                    <input
                                                        type="checkbox"
                                                        name="liver_failure"
                                                        checked={formData.liver_failure}
                                                        onChange={handleInputChange}
                                                        className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
                                                    />
                                                    <span className="font-medium text-gray-700">
                                                        Liver Failure / Hepatic Impairment
                                                    </span>
                                                </label>
                                                <label className="flex items-center gap-3 p-3 border border-pink-200 bg-pink-50/40 rounded-lg cursor-pointer hover:bg-pink-50">
                                                    <input
                                                        type="checkbox"
                                                        name="is_pregnant"
                                                        checked={formData.is_pregnant}
                                                        onChange={(e) => {
                                                            const isChecked = e.target.checked;
                                                            setFormData(prev => ({
                                                                ...prev,
                                                                is_pregnant: isChecked,
                                                                gender: isChecked ? 'female' : prev.gender
                                                            }));
                                                        }}
                                                        className="w-5 h-5 text-pink-600 rounded focus:ring-pink-500"
                                                    />
                                                    <span className="font-bold text-pink-900 flex items-center gap-2">
                                                        🤰 Pregnant
                                                    </span>
                                                </label>
                                                <label className="flex items-center gap-3 p-3 border border-purple-200 bg-purple-50/40 rounded-lg cursor-pointer hover:bg-purple-50">
                                                    <input
                                                        type="checkbox"
                                                        name="is_lactating"
                                                        checked={formData.is_lactating}
                                                        onChange={(e) => {
                                                            const isChecked = e.target.checked;
                                                            setFormData(prev => ({
                                                                ...prev,
                                                                is_lactating: isChecked,
                                                                gender: isChecked ? 'female' : prev.gender
                                                            }));
                                                        }}
                                                        className="w-5 h-5 text-purple-600 rounded focus:ring-purple-500"
                                                    />
                                                    <span className="font-bold text-purple-900 flex items-center gap-2">
                                                        🍼 Lactating / Breastfeeding
                                                    </span>
                                                </label>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Medications */}
                            {selectedCategories.includes('medications') && (
                                <div className="bg-white rounded-xl shadow-sm border-l-4 border-purple-500 overflow-hidden">
                                    <button
                                        onClick={() => toggleSection('medications')}
                                        className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
                                    >
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                                <FaPills className="text-purple-500" /> Medications
                                            </h3>
                                            <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                                                {formData.medications.length}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {!expandedSections.medications &&
                                                formData.medications.length > 0 && (
                                                    <span className="text-xs text-gray-400 mr-2">
                                                        {formData.medications.length} medication
                                                        {formData.medications.length > 1 ? 's' : ''}
                                                    </span>
                                                )}
                                            <div className="text-gray-400">
                                                {expandedSections.medications ? (
                                                    <FaChevronDown />
                                                ) : (
                                                    <FaChevronRight />
                                                )}
                                            </div>
                                        </div>
                                    </button>
                                    {expandedSections.medications && (
                                        <div className="p-4 pt-0">
                                            <VoiceEntry
                                                onApply={applyMedicationVoiceEntry}
                                                placeholder="Drug name Amlodipine, brand name Norvasc, indication Hypertension, dose 5, unit mg, dosage form Tablet, route Oral, frequency Once daily, duration 30 days, status Active."
                                            />
                                            
                                            {showMedicationVoicePreview && (
                                                <div className="mb-4 p-4 border border-blue-200 rounded-lg bg-blue-50">
                                                    <h4 className="font-semibold mb-3">
                                                        Review Dictated Medication
                                                    </h4>
                                            
                                                    {Object.entries(medicationVoiceData).map(([field, value]) => (
                                                        <div key={field} className="mb-2">
                                                            <label className="block text-xs font-medium mb-1">
                                                                {field.replace(/_/g, ' ')}
                                                            </label>
                                                            <input
                                                                type="text"
                                                                value={value}
                                                                onChange={(e) =>
                                                                    setMedicationVoiceData(previous => ({
                                                                        ...previous,
                                                                        [field]: e.target.value
                                                                    }))
                                                                }
                                                                className="w-full border rounded-lg p-2 text-sm"
                                                            />
                                                        </div>
                                                    ))}
                                            
                                                    <button
                                                        type="button"
                                                        onClick={confirmMedicationVoiceEntry}
                                                        className="px-4 py-2 bg-green-600 text-white rounded-lg"
                                                    >
                                                        Confirm and Add Medication
                                                    </button>
                                            
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowMedicationVoicePreview(false)}
                                                        className="ml-2 px-4 py-2 border rounded-lg"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            )}
                                            <div className="flex items-center justify-between mb-4">
                                                <button
                                                    onClick={addMedication}
                                                    className="flex items-center gap-2 text-sm bg-purple-100 text-purple-700 px-3 py-1.5 rounded-lg hover:bg-purple-200 font-medium"
                                                >
                                                    <FaPlus /> Add Medication
                                                </button>
                                            </div>

                                            {formData.medications.length === 0 ? (
                                                <div className="text-center py-6 text-gray-500 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                                                    No medications added. Click "Add Medication" to
                                                    include drugs in the analysis.
                                                </div>
                                            ) : (
                                                <div className="space-y-4 max-h-[400px] overflow-y-auto pr-1">
                                                    {formData.medications.map((med, index) => (
                                                        <div
                                                            key={index}
                                                            className="bg-gray-50 p-4 rounded-lg border border-gray-200 relative"
                                                        >
                                                            <button
                                                                onClick={() => removeMedication(index)}
                                                                className="absolute top-2 right-2 text-red-400 hover:text-red-600 p-1 bg-white rounded-full shadow-sm hover:shadow"
                                                                title="Remove medication"
                                                            >
                                                                <FaTimes className="w-3 h-3" />
                                                            </button>

                                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                                <div>
                                                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                                                        Drug Name
                                                                    </label>
                                                                    <input
                                                                        type="text"
                                                                        value={med.drug_name}
                                                                        onChange={(e) =>
                                                                            updateMedication(
                                                                                index,
                                                                                'drug_name',
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        className="w-full p-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                                                                        placeholder="Generic Name"
                                                                    />
                                                                </div>

                                                                <div>
                                                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                                                        Indication
                                                                    </label>
                                                                    <input
                                                                        type="text"
                                                                        value={med.indication}
                                                                        onChange={(e) =>
                                                                            updateMedication(
                                                                                index,
                                                                                'indication',
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        className="w-full p-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                                                                        placeholder="Reason for use"
                                                                    />
                                                                </div>

                                                                <div className="w-full min-w-0">
                                                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                                                        Dose / Unit
                                                                    </label>
                                                                
                                                                    <div className="flex w-full gap-2">
                                                                        <input
                                                                            type="text"
                                                                            value={med.dose || ''}
                                                                            onChange={(e) =>
                                                                                updateMedication(index, 'dose', e.target.value)
                                                                            }
                                                                            className="w-1/2 min-w-0 p-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                                                                            placeholder="Dose"
                                                                        />
                                                                
                                                                        <input
                                                                            type="text"
                                                                            value={med.unit || ''}
                                                                            onChange={(e) =>
                                                                                updateMedication(index, 'unit', e.target.value)
                                                                            }
                                                                            className="w-1/2 min-w-0 p-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                                                                            placeholder="Unit"
                                                                        />
                                                                    </div>
                                                                </div>

                                                                <div>
                                                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                                                        Dosage Form
                                                                    </label>
                                                                    <select
                                                                        value={med.dosage_form}
                                                                        onChange={(e) =>
                                                                            updateMedication(
                                                                                index,
                                                                                'dosage_form',
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        className="w-full p-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500 bg-white"
                                                                    >
                                                                        <option value="Tablet">Tablet</option>
                                                                        <option value="Capsule">Capsule</option>
                                                                        <option value="Injection">Injection</option>
                                                                        <option value="Syrup">Syrup</option>
                                                                        <option value="Suspension">Suspension</option>
                                                                        <option value="Inhaler">Inhaler</option>
                                                                        <option value="Cream/Ointment">
                                                                            Cream/Ointment
                                                                        </option>
                                                                        <option value="Drops">Drops</option>
                                                                        <option value="Other">Other</option>
                                                                    </select>
                                                                </div>

                                                                <div>
                                                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                                                        Route
                                                                    </label>
                                                                    <select
                                                                        value={med.route}
                                                                        onChange={(e) =>
                                                                            updateMedication(
                                                                                index,
                                                                                'route',
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        className="w-full p-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500 bg-white"
                                                                    >
                                                                        <option value="">Select...</option>
                                                                        {routeOptions.map((route) => (
                                                                            <option key={route.value} value={route.value}>
                                                                                {route.label}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                </div>

                                                                <div>
                                                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                                                        Frequency
                                                                    </label>
                                                                    <select
                                                                        value={med.frequency}
                                                                        onChange={(e) =>
                                                                            updateMedication(
                                                                                index,
                                                                                'frequency',
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        className="w-full p-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500 bg-white"
                                                                    >
                                                                        <option value="">Select Frequency Code (1-4)...</option>
                                                                        {frequencyOptions.map(freq => (
                                                                            <option key={freq.code || freq.value || freq} value={freq.label || freq.value || freq}>
                                                                                {freq.label || freq.value || freq}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                </div>

                                                                <div>
                                                                    <label className="block text-xs font-medium text-gray-700 mb-1">
                                                                        Duration
                                                                    </label>
                                                                    <input
                                                                        type="text"
                                                                        value={med.duration}
                                                                        onChange={(e) =>
                                                                            updateMedication(
                                                                                index,
                                                                                'duration',
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        className="w-full p-1.5 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-purple-500"
                                                                        placeholder="e.g. 7 days, 4 weeks"
                                                                    />
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Run Analysis Button - Full Width */}
                {selectedCategories.length > 0 && (
                    <div className="flex justify-center pt-6 pb-6 mt-4">
                        <button
                            onClick={handleRunAnalysis}
                            className="flex items-center gap-2 px-10 py-3.5 rounded-xl font-bold shadow-lg transition-all text-lg bg-gradient-to-r from-blue-600 to-purple-600 text-white hover:shadow-xl hover:-translate-y-1"
                        >
                            <FaPlay /> Run Clinical Analysis
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default ClinicalPharmacyTool;
