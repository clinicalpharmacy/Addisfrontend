import React, { useState, useEffect } from 'react';
import api from '../../utils/api';
import {
    FaClipboardList,
    FaEdit,
    FaSave,
    FaTrash,
    FaCalendarAlt,
    FaFileMedical,
    FaSync,
    FaPlus
} from 'react-icons/fa';

// Store the classification and assessment together in the existing `goals` field.
const formatAssessment = (text, types = []) => {
    const selected = ['Potential', 'Actual'].filter(type => types.includes(type));
    return `${selected.map(type => `[${type}]`).join(' ')}\n\n${text.trim()}`;
};

const parseAssessment = (value = '') => {
    const match = value.match(/^(\[(?:Potential|Actual)\](?:\s+\[(?:Potential|Actual)\])*)\s*\n\s*\n([\s\S]*)$/);
    if (!match) return { text: value, types: [] }; // Supports older saved assessments.
    const types = ['Potential', 'Actual'].filter(type => match[1].includes(`[${type}]`));
    return { text: match[2], types };
};

const PhAssistPlan = ({ patientCode, standalone = false, onDataChange }) => {
    const [pharmacyAssessment, setPharmacyAssessment] = useState('');
    const [assessmentTypes, setAssessmentTypes] = useState([]);
    const [plan, setPlan] = useState('');
    const [savedPlans, setSavedPlans] = useState([]);
    const [editIndex, setEditIndex] = useState(null);
    const [loading, setLoading] = useState(false);
    const [planType, setPlanType] = useState('');
    const [followUpDate, setFollowUpDate] = useState('');
    const [showForm, setShowForm] = useState(false);

    useEffect(() => {
        if (patientCode && !standalone) {
            fetchSavedPlans();
        }
    }, [patientCode]);

    // Report data changes to parent
    useEffect(() => {
        if (standalone && onDataChange) {
            onDataChange(savedPlans);
        }
    }, [savedPlans, standalone]);

    const fetchSavedPlans = async () => {
        try {
            setLoading(true);
            const result = await api.get(`/pharmacy-plans/patient/${patientCode}`);

            if (result.success && result.plans) {
                setSavedPlans(result.plans);
            }
        } catch (error) {
            console.error('Error fetching pharmacy plans:', error);
        } finally {
            setLoading(false);
        }
    };

    const savePlan = async () => {
        try {
            setLoading(true);

            if (!pharmacyAssessment.trim() || !plan.trim() || assessmentTypes.length === 0) {
                alert('Please complete the Pharmacy Assessment, select Potential and/or Actual, and fill in the Pharmacist Plan.');
                setLoading(false);
                return;
            }

            const planData = {
                patient_code: patientCode,
                plan_type: planType || null,
                goals: formatAssessment(pharmacyAssessment, assessmentTypes),
                medications: '',
                monitoring: '',
                follow_up: followUpDate || null,
                notes: plan
            };

            if (standalone) {
                // Local-only mode
                if (editIndex !== null) {
                    setSavedPlans(prev => prev.map(p => p.id === editIndex ? { ...p, ...planData, updated_at: new Date().toISOString() } : p));
                } else {
                    const newPlan = { ...planData, id: Date.now(), created_at: new Date().toISOString() };
                    setSavedPlans(prev => [...prev, newPlan]);
                }
                alert(`Plan ${editIndex !== null ? 'updated' : 'saved'} locally!`);
                setPharmacyAssessment('');
                setAssessmentTypes([]);
                setPlan('');
                setFollowUpDate('');
                setPlanType('');
                setEditIndex(null);
                setShowForm(false);
            } else {
                let result;
                if (editIndex !== null) {
                    result = await api.put(`/pharmacy-plans/${editIndex}`, planData);
                } else {
                    result = await api.post('/pharmacy-plans', planData);
                }

                if (result.success) {
                    alert(`Plan ${editIndex !== null ? 'updated' : 'saved'} successfully!`);
                    setPharmacyAssessment('');
                    setAssessmentTypes([]);
                    setPlan('');
                    setFollowUpDate('');
                    setPlanType('');
                    setEditIndex(null);
                    setShowForm(false);
                    fetchSavedPlans();
                } else {
                    throw new Error(result.error || 'Failed to save plan');
                }
            }
        } catch (error) {
            console.error('Error saving plan:', error);
            alert('Error: ' + (error?.error || error?.response?.data?.error || error?.message || 'Failed to save plan'));
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (planItem) => {
        const parsedAssessment = parseAssessment(planItem.goals || '');
        setPharmacyAssessment(parsedAssessment.text);
        setAssessmentTypes(parsedAssessment.types);
        setPlan(planItem.notes || '');
        setPlanType(planItem.plan_type || '');
        setFollowUpDate(planItem.follow_up || '');
        setEditIndex(planItem.id);
        setShowForm(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleDelete = async (planId) => {
        if (!window.confirm('Are you sure you want to delete this plan?')) return;

        if (standalone) {
            setSavedPlans(prev => prev.filter(p => p.id !== planId));
            alert('Plan deleted!');
            return;
        }

        try {
            const result = await api.delete(`/pharmacy-plans/${planId}`);
            if (result.success) {
                alert('Plan deleted successfully!');
                fetchSavedPlans();
            }
        } catch (error) {
            console.error('Error deleting plan:', error);
            alert('Error deleting plan: ' + (error?.error || error?.response?.data?.error || error?.message || 'Failed'));
        }
    };

    const resetForm = () => {
        setPharmacyAssessment('');
        setAssessmentTypes([]);
        setPlan('');
        setFollowUpDate('');
        setPlanType('');
        setEditIndex(null);
        setShowForm(false);
    };

    return (
        <div className="bg-white rounded-xl shadow-lg p-3 md:p-6 overflow-x-hidden max-w-full">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-4 md:mb-6 gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="bg-green-100 p-2 md:p-3 rounded-full flex-shrink-0">
                        <FaClipboardList className="text-green-600 text-lg md:text-xl" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-xl md:text-2xl font-bold text-gray-800 truncate">Pharmacy Assessment & Plan</h2>
                        <p className="text-xs md:text-base text-gray-600 flex items-center gap-2 truncate">
                            <span>Case No.</span>
                            <span className="font-semibold bg-green-50 px-2 py-1 rounded text-xs md:text-sm">{patientCode}</span>
                        </p>
                    </div>
                </div>
                <button
                    onClick={fetchSavedPlans}
                    className="text-green-600 hover:text-green-800 flex items-center gap-2 px-3 md:px-4 py-2 border border-green-200 rounded-lg hover:bg-green-50 transition text-sm flex-shrink-0"
                >
                    <FaSync className={`${loading ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Refresh</span>
                </button>
            </div>

            {/* Quick Stats - inline text */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-4 md:mb-6 text-sm text-gray-600">
                <span>
                    Total Plans: <span className="font-semibold text-green-700">{savedPlans.length}</span>
                </span>
                <span className="hidden sm:inline text-gray-300">|</span>
                <span>
                    With Follow-up: <span className="font-semibold text-blue-700">{savedPlans.filter(p => p.follow_up).length}</span>
                </span>
                <span className="hidden sm:inline text-gray-300">|</span>
                <span>
                    With Notes: <span className="font-semibold text-purple-700">{savedPlans.filter(p => p.plan_type).length}</span>
                </span>
                <span className="hidden sm:inline text-gray-300">|</span>
                <span>
                    Last Month: <span className="font-semibold text-teal-700">
                        {savedPlans.filter(p => {
                            if (!p.created_at) return false;
                            const lastMonth = new Date();
                            lastMonth.setMonth(lastMonth.getMonth() - 1);
                            return new Date(p.created_at) > lastMonth;
                        }).length}
                    </span>
                </span>
            </div>

            {/* Toggle Form Button */}
            <div className="mb-4">
                <button
                    onClick={() => setShowForm(!showForm)}
                    className="flex items-center gap-2 px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition"
                >
                    <FaPlus />
                    {showForm ? 'Hide Assessment Form' : 'New Assessment & Plan'}
                </button>
            </div>

            {/* Input Form - Collapsible */}
            {showForm && (
                <div className="bg-gray-50 rounded-lg p-3 md:p-6 mb-4 md:mb-8 border border-gray-200">
                    <div className="flex justify-between items-center mb-6">
                        <h3 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
                            <FaFileMedical />
                            {editIndex !== null ? 'Edit Assessment & Plan' : 'New Assessment & Plan'}
                        </h3>
                    </div>

                    <div className="space-y-4">
                        {/* Progress Note */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                Progress Note
                            </label>
                            <textarea
                                value={planType}
                                onChange={(e) => setPlanType(e.target.value)}
                                rows="3"
                                className="w-full border border-gray-300 rounded-lg p-3 focus:ring-2 focus:ring-green-500"
                                placeholder="Optional clinical progress note..."
                            />
                        </div>

                        {/* Follow-up Date */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                Follow-up Date
                            </label>
                            <div className="flex items-center">
                                <FaCalendarAlt className="text-gray-400 mr-2" />
                                <input
                                    type="date"
                                    value={followUpDate}
                                    onChange={(e) => setFollowUpDate(e.target.value)}
                                    className="w-full border border-gray-300 rounded-lg p-3 focus:ring-2 focus:ring-green-500"
                                />
                            </div>
                        </div>

                        {/* Pharmacy Assessment and mandatory classification */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                Pharmacy Assessment *
                            </label>
                            <div className="border border-gray-300 rounded-lg p-3 bg-white">
                                <p className="text-sm font-medium text-gray-700 mb-2">
                                    Assessment classification * <span className="font-normal text-gray-500">(select at least one)</span>
                                </p>
                                <div className="flex flex-wrap gap-5 mb-3">
                                    {['Potential', 'Actual'].map(type => (
                                        <label key={type} className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={assessmentTypes.includes(type)}
                                                onChange={(e) => setAssessmentTypes(prev =>
                                                    e.target.checked
                                                        ? [...prev, type]
                                                        : prev.filter(item => item !== type)
                                                )}
                                                className="h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
                                            />
                                            {type}
                                        </label>
                                    ))}
                                </div>
                                <textarea
                                    value={pharmacyAssessment}
                                    onChange={(e) => setPharmacyAssessment(e.target.value)}
                                    rows="4"
                                    className="w-full border border-gray-300 rounded-lg p-3 focus:ring-2 focus:ring-green-500"
                                    placeholder="Document your comprehensive pharmacy assessment..."
                                    required
                                />
                            </div>
                        </div>

                        {/* Pharmacy Plan */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                Pharmacy Plan *
                            </label>
                            <textarea
                                value={plan}
                                onChange={(e) => setPlan(e.target.value)}
                                rows="4"
                                className="w-full border border-gray-300 rounded-lg p-3 focus:ring-2 focus:ring-green-500"
                                placeholder="Outline your recommendations and follow-up plan..."
                                required
                            />
                        </div>

                        {/* Action Buttons */}
                        <div className="flex gap-3">
                            <button
                                onClick={savePlan}
                                disabled={loading}
                                className="bg-green-500 hover:bg-green-600 text-white px-6 py-3 rounded-lg flex items-center gap-2 disabled:opacity-50"
                            >
                                <FaSave /> {loading ? 'Saving...' : (editIndex !== null ? 'Update Plan' : 'Save Plan')}
                            </button>

                            {(editIndex !== null || showForm) && (
                                <button
                                    onClick={resetForm}
                                    className="bg-gray-300 hover:bg-gray-400 text-gray-800 px-6 py-3 rounded-lg"
                                >
                                    Cancel
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Saved Plans List */}
            <div>
                <h3 className="text-lg font-semibold mb-4 text-gray-800 flex items-center gap-2">
                    <FaClipboardList />
                    Saved Pharmacy Assessments & Plans ({savedPlans.length})
                </h3>

                {loading ? (
                    <div className="text-center py-8">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-500 mx-auto"></div>
                        <p className="text-gray-600 mt-2">Loading plans...</p>
                    </div>
                ) : savedPlans.length === 0 ? (
                    <div className="text-center py-12 border-2 border-dashed border-gray-300 rounded-lg bg-gray-50">
                        <FaClipboardList className="text-4xl mx-auto mb-3 text-gray-300" />
                        <p className="text-gray-500">No pharmacy assessments and plans saved yet.</p>
                        <p className="text-sm text-gray-400 mt-1">
                            Click "New Assessment & Plan" to create your first plan
                        </p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {savedPlans.map((item, index) => (
                            <div key={item.id} className="border rounded-lg p-4 bg-gray-50 hover:bg-white transition hover:shadow-md">
                                <div className="flex flex-col md:flex-row md:justify-between md:items-start mb-4 gap-2">
                                    <div>
                                        <h4 className="font-semibold text-gray-800">
                                            Plan #{index + 1}
                                        </h4>
                                        {item.follow_up && (
                                            <p className="text-sm text-gray-500 mt-1 flex items-center gap-1">
                                                <FaCalendarAlt className="text-xs" />
                                                Follow-up: {new Date(item.follow_up).toLocaleDateString()}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex gap-2">
                                        <button 
                                            onClick={() => handleEdit(item)} 
                                            className="text-blue-500 hover:text-blue-700 px-2 py-1 hover:bg-blue-50 rounded transition"
                                        >
                                            <FaEdit className="inline mr-1" /> Edit
                                        </button>
                                        <button 
                                            onClick={() => handleDelete(item.id)} 
                                            className="text-red-500 hover:text-red-700 px-2 py-1 hover:bg-red-50 rounded transition"
                                        >
                                            <FaTrash className="inline mr-1" /> Delete
                                        </button>
                                    </div>
                                </div>

                                {item.plan_type && (
                                    <div className="mb-3">
                                        <h5 className="font-medium text-gray-700 mb-1 text-sm">
                                            Progress Note
                                        </h5>
                                        <div className="bg-blue-50 border border-blue-200 rounded p-3 whitespace-pre-wrap text-sm">
                                            {item.plan_type}
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <h5 className="font-medium text-gray-700 mb-2">
                                            Pharmacy Assessment
                                        </h5>
                                        <div className="bg-white border rounded p-3">
                                            {(() => {
                                                const parsed = parseAssessment(item.goals || '');
                                                return (
                                                    <>
                                                        {parsed.types.length > 0 && (
                                                            <div className="flex flex-wrap gap-2 mb-2">
                                                                {parsed.types.map(type => (
                                                                    <span key={type} className="inline-flex items-center rounded-full bg-green-100 text-green-800 px-2.5 py-1 text-xs font-semibold">
                                                                        {type}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                        <p className="whitespace-pre-wrap">{parsed.text}</p>
                                                    </>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                    <div>
                                        <h5 className="font-medium text-gray-700 mb-2">
                                            Pharmacist Plan
                                        </h5>
                                        <div className="bg-white border rounded p-3 whitespace-pre-wrap">
                                            {item.notes}
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-3 text-xs text-gray-400">
                                    Created: {new Date(item.created_at).toLocaleString()}
                                    {item.updated_at !== item.created_at && ` | Updated: ${new Date(item.updated_at).toLocaleString()}`}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default PhAssistPlan;
