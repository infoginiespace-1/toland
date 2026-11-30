'use client';

import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Printer,
  Clock,
  Thermometer,
  Calculator,
  X,
  Droplets,
  FlaskConical,
} from 'lucide-react';

interface WashingRecipe {
  id: string;
  recipe_code: string;
  recipe_name: string;
  style_or_fit: string;
  wash_type: string;
  liquor_ratio: string;
  enzyme_grams_per_piece: number;
  pumice_stone_kg_per_100pcs: number;
  cycle_duration_mins: number;
  water_temperature_c: number;
  softener_type: string;
  target_shade?: string;
  estimated_cost_per_piece: number;
  technician_notes?: string;
  created_at: string;
}

interface WashingRecipesManagerProps {
  initialRecipes: WashingRecipe[];
}

export function WashingRecipesManager({
  initialRecipes = [],
}: WashingRecipesManagerProps) {
  const [recipes, setRecipes] = useState<WashingRecipe[]>(initialRecipes);
  const [searchTerm, setSearchTerm] = useState('');
  const [washTypeFilter, setWashTypeFilter] = useState('all');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedRecipeCard, setSelectedRecipeCard] = useState<WashingRecipe | null>(null);

  // Batch Chemical Calculator State
  const [batchJeansCount, setBatchJeansCount] = useState<number>(200);
  const [selectedCalcRecipeId, setSelectedCalcRecipeId] = useState<string>(
    recipes[0]?.id || ''
  );

  // Add Recipe Form
  const [recipeForm, setRecipeForm] = useState({
    recipe_code: 'WSH-STN-05',
    recipe_name: 'Heavy Pumice Stone Bleach Wash',
    style_or_fit: 'Baggy Denim Jeans',
    wash_type: 'stone_wash',
    liquor_ratio: '1:7',
    enzyme_grams_per_piece: 16,
    pumice_stone_kg_per_100pcs: 28,
    cycle_duration_mins: 50,
    water_temperature_c: 55,
    softener_type: 'Cationic Silicon Softener',
    target_shade: 'Light Indigo High Contrast',
    estimated_cost_per_piece: 46,
    technician_notes: 'Rinse with sodium bisulfite after hypochlorite bleach step.',
  });

  const [loading, setLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  // Metrics
  const metrics = useMemo(() => {
    const total = recipes.length;
    const avgMins = total > 0 ? Math.round(recipes.reduce((s, r) => s + (Number(r.cycle_duration_mins) || 0), 0) / total) : 0;
    const avgCost = total > 0 ? Math.round((recipes.reduce((s, r) => s + (Number(r.estimated_cost_per_piece) || 0), 0) / total) * 10) / 10 : 0;
    const avgEnzyme = total > 0 ? Math.round((recipes.reduce((s, r) => s + (Number(r.enzyme_grams_per_piece) || 0), 0) / total) * 10) / 10 : 0;

    return { total, avgMins, avgCost, avgEnzyme };
  }, [recipes]);

  // Batch Dosage Output
  const batchDosage = useMemo(() => {
    const activeR = recipes.find((r) => r.id === selectedCalcRecipeId) || recipes[0];
    if (!activeR) return null;

    const count = Number(batchJeansCount) || 0;
    const avgJeansWeightKg = 0.65; // ~650g dry denim
    const totalDryWeightKg = count * avgJeansWeightKg;

    // Liquor ratio parsing (e.g. "1:7" -> 7 liters per kg dry weight)
    const ratioNum = Number(activeR.liquor_ratio.split(':')[1]) || 7;
    const waterLiters = Math.round(totalDryWeightKg * ratioNum);

    const enzymeKg = Number(((count * activeR.enzyme_grams_per_piece) / 1000).toFixed(2));
    const stonesKg = Number(((count / 100) * activeR.pumice_stone_kg_per_100pcs).toFixed(1));
    const totalCost = Math.round(count * activeR.estimated_cost_per_piece);

    return {
      activeR,
      totalDryWeightKg: Math.round(totalDryWeightKg),
      waterLiters,
      enzymeKg,
      stonesKg,
      totalCost,
    };
  }, [batchJeansCount, selectedCalcRecipeId, recipes]);

  // Create Recipe
  const handleCreateRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/washing-recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recipeForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create recipe');

      setRecipes([data.recipe, ...recipes]);
      setIsAddModalOpen(false);
      showToast(`Recipe ${data.recipe.recipe_code} created successfully`);
    } catch (err: any) {
      showToast(err.message || 'Error creating recipe', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Filtered Recipes
  const filteredRecipes = useMemo(() => {
    return recipes.filter((r) => {
      const matchSearch =
        r.recipe_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.recipe_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.target_shade || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchType = washTypeFilter === 'all' || r.wash_type === washTypeFilter;
      return matchSearch && matchType;
    });
  }, [recipes, searchTerm, washTypeFilter]);

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMsg && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg shadow-xl border flex items-center gap-2 text-sm font-medium ${
            toastMsg.type === 'success'
              ? 'bg-emerald-900/90 border-emerald-600 text-emerald-100'
              : 'bg-rose-900/90 border-rose-600 text-rose-100'
          }`}
        >
          {toastMsg.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-400" />
          )}
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white flex items-center gap-2.5">
            <Sparkles className="w-7 h-7 text-[#14532D] dark:text-emerald-500" />
            Denim Washing Recipe & Chemical Formulation Master
          </h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
            Standardize enzyme, stone wash, and tint chemical recipes to maintain batch-to-batch denim shade consistency.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-sm font-medium shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            New Washing Recipe
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Master Formulations</span>
            <FlaskConical className="w-4 h-4 text-[#14532D] dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2">
            {metrics.total}
          </p>
          <p className="text-xs text-gray-500 mt-1">Standardized wash styles</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Avg Chemical Cost</span>
            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2">
            ₹{metrics.avgCost} / pc
          </p>
          <p className="text-xs text-gray-500 mt-1">Enzyme, stones & softeners</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Avg Wash Cycle</span>
            <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2">
            {metrics.avgMins} mins
          </p>
          <p className="text-xs text-gray-500 mt-1">Drum rotation & rinse</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Avg Bio-Enzyme</span>
            <Droplets className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          </div>
          <p className="text-2xl font-bold text-cyan-600 dark:text-cyan-400 mt-2">
            {metrics.avgEnzyme} g / pc
          </p>
          <p className="text-xs text-gray-500 mt-1">Cellulase dosage</p>
        </div>
      </div>

      {/* Laundry Drum Batch Dosage Calculator Box */}
      {batchDosage && (
        <div className="bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/30 dark:to-teal-950/30 p-5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h3 className="font-bold text-sm text-emerald-950 dark:text-emerald-200 uppercase tracking-wider flex items-center gap-2">
                <Calculator className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                Live Laundry Drum Batch Chemical Calculator
              </h3>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                Calculate exact chemical kilograms & water volume required for a wash load.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 bg-white dark:bg-neutral-900 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700">
                <span className="text-xs font-bold text-gray-500 uppercase">Batch Size:</span>
                <input
                  type="number"
                  min="20"
                  step="20"
                  value={batchJeansCount}
                  onChange={(e) => setBatchJeansCount(Number(e.target.value))}
                  className="w-20 font-bold text-sm text-center border-b border-emerald-600 bg-transparent focus:outline-none"
                />
                <span className="text-xs text-gray-500">jeans</span>
              </div>
              <select
                value={selectedCalcRecipeId}
                onChange={(e) => setSelectedCalcRecipeId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-neutral-900 text-xs font-bold"
              >
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.recipe_name} ({r.recipe_code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="bg-white/80 dark:bg-neutral-900/80 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <span className="text-gray-400 uppercase text-[10px] block font-semibold">Dry Denim Weight:</span>
              <p className="text-lg font-bold text-gray-900 dark:text-white mt-1">
                {batchDosage.totalDryWeightKg} kg
              </p>
            </div>

            <div className="bg-white/80 dark:bg-neutral-900/80 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <span className="text-gray-400 uppercase text-[10px] block font-semibold">Water Volume (L):</span>
              <p className="text-lg font-bold text-blue-600 mt-1">
                {batchDosage.waterLiters} Liters
              </p>
              <span className="text-[10px] text-gray-400">Ratio {batchDosage.activeR.liquor_ratio}</span>
            </div>

            <div className="bg-white/80 dark:bg-neutral-900/80 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <span className="text-gray-400 uppercase text-[10px] block font-semibold">Bio-Enzyme Required:</span>
              <p className="text-lg font-bold text-emerald-600 mt-1">
                {batchDosage.enzymeKg} kg
              </p>
              <span className="text-[10px] text-gray-400">{batchDosage.activeR.enzyme_grams_per_piece} g/pc</span>
            </div>

            <div className="bg-white/80 dark:bg-neutral-900/80 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <span className="text-gray-400 uppercase text-[10px] block font-semibold">Pumice Stone Load:</span>
              <p className="text-lg font-bold text-purple-600 mt-1">
                {batchDosage.stonesKg} kg
              </p>
              <span className="text-[10px] text-gray-400">Volcanic stones</span>
            </div>

            <div className="bg-white/80 dark:bg-neutral-900/80 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <span className="text-gray-400 uppercase text-[10px] block font-semibold">Total Wash Cost:</span>
              <p className="text-lg font-bold text-[#14532D] dark:text-emerald-400 mt-1">
                ₹{batchDosage.totalCost.toLocaleString('en-IN')}
              </p>
              <span className="text-[10px] text-gray-400">₹{batchDosage.activeR.estimated_cost_per_piece}/pc</span>
            </div>
          </div>
        </div>
      )}

      {/* Recipes Cards Grid */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search recipe code, style, shade..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="w-4 h-4 text-gray-400" />
            <select
              value={washTypeFilter}
              onChange={(e) => setWashTypeFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm"
            >
              <option value="all">All Wash Types</option>
              <option value="stone_wash">Stone Wash</option>
              <option value="enzyme_bio">Bio Enzyme</option>
              <option value="bleach_wash">Bleach Wash</option>
              <option value="resin_rinse">Resin 3D Rinse</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRecipes.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-sm space-y-3"
            >
              <div className="flex justify-between items-start">
                <div>
                  <span className="px-2 py-0.5 rounded font-mono text-xs font-bold bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-neutral-300">
                    {r.recipe_code}
                  </span>
                  <h3 className="font-bold text-base text-gray-900 dark:text-white mt-1">
                    {r.recipe_name}
                  </h3>
                  <p className="text-xs text-gray-500">{r.style_or_fit}</p>
                </div>
                <div className="text-right">
                  <span className="font-bold text-base text-[#14532D] dark:text-emerald-400">
                    ₹{r.estimated_cost_per_piece}
                  </span>
                  <span className="block text-[10px] text-gray-400 uppercase">per piece</span>
                </div>
              </div>

              {/* Formulation Parameters Grid */}
              <div className="grid grid-cols-4 gap-2 bg-gray-50 dark:bg-neutral-800/40 p-2.5 rounded-lg text-xs">
                <div>
                  <span className="text-gray-400 block text-[10px]">ENZYME:</span>
                  <strong>{r.enzyme_grams_per_piece} g/pc</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px]">STONES:</span>
                  <strong>{r.pumice_stone_kg_per_100pcs} kg/100</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px]">TIME:</span>
                  <strong>{r.cycle_duration_mins} mins</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px]">TEMP:</span>
                  <strong>{r.water_temperature_c}°C</strong>
                </div>
              </div>

              {r.target_shade && (
                <div className="text-xs text-gray-600 dark:text-neutral-300">
                  <strong className="text-gray-400 text-[10px] uppercase block">Target Shade Effect:</strong>
                  <span>{r.target_shade}</span>
                </div>
              )}

              {r.technician_notes && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 p-2 rounded-lg border border-amber-200 dark:border-amber-800/50">
                  <strong>Technician Note:</strong> {r.technician_notes}
                </p>
              )}

              <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-neutral-800">
                <button
                  onClick={() => setSelectedRecipeCard(r)}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-neutral-700 hover:bg-gray-100 dark:hover:bg-neutral-800 text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Drum Operator Card
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add Recipe Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-lg w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200 dark:border-neutral-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Create Denim Washing Chemical Recipe
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRecipe} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Recipe Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={recipeForm.recipe_code}
                    onChange={(e) => setRecipeForm({ ...recipeForm, recipe_code: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Wash Type *
                  </label>
                  <select
                    value={recipeForm.wash_type}
                    onChange={(e) => setRecipeForm({ ...recipeForm, wash_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-semibold"
                  >
                    <option value="stone_wash">Stone Wash</option>
                    <option value="enzyme_bio">Bio Enzyme</option>
                    <option value="bleach_wash">Bleach Wash</option>
                    <option value="resin_rinse">Resin Rinse</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Recipe Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Heavy Enzyme Stone Wash & 3D Whisker Tint"
                  value={recipeForm.recipe_name}
                  onChange={(e) => setRecipeForm({ ...recipeForm, recipe_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Enzyme (g / piece)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={recipeForm.enzyme_grams_per_piece}
                    onChange={(e) =>
                      setRecipeForm({ ...recipeForm, enzyme_grams_per_piece: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Pumice Stone (kg / 100 pcs)
                  </label>
                  <input
                    type="number"
                    value={recipeForm.pumice_stone_kg_per_100pcs}
                    onChange={(e) =>
                      setRecipeForm({ ...recipeForm, pumice_stone_kg_per_100pcs: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Cycle (Mins)
                  </label>
                  <input
                    type="number"
                    value={recipeForm.cycle_duration_mins}
                    onChange={(e) =>
                      setRecipeForm({ ...recipeForm, cycle_duration_mins: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold text-center"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Water Temp (°C)
                  </label>
                  <input
                    type="number"
                    value={recipeForm.water_temperature_c}
                    onChange={(e) =>
                      setRecipeForm({ ...recipeForm, water_temperature_c: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold text-center"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Cost / Pc (₹)
                  </label>
                  <input
                    type="number"
                    value={recipeForm.estimated_cost_per_piece}
                    onChange={(e) =>
                      setRecipeForm({ ...recipeForm, estimated_cost_per_piece: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold text-center text-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Target Shade & Finishing Notes
                </label>
                <textarea
                  rows={2}
                  value={recipeForm.technician_notes}
                  onChange={(e) => setRecipeForm({ ...recipeForm, technician_notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 dark:border-neutral-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white font-semibold transition"
                >
                  {loading ? 'Saving...' : 'Save Recipe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Drum Card Modal */}
      {selectedRecipeCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2 border-gray-200 dark:border-neutral-800">
              <span className="text-xs font-bold uppercase tracking-wider text-[#14532D] dark:text-emerald-400">
                Laundry Drum Batch Card
              </span>
              <button onClick={() => setSelectedRecipeCard(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border border-gray-400 dark:border-neutral-600 p-4 rounded-xl space-y-3 bg-white dark:bg-neutral-950 font-mono text-xs">
              <div className="text-center pb-2 border-b border-gray-200 dark:border-neutral-800">
                <h4 className="font-extrabold text-sm text-gray-900 dark:text-white uppercase font-sans">
                  Toland Denim Laundry Unit
                </h4>
                <p className="text-gray-500 text-[10px] font-sans">
                  Operator Recipe Card | Recipe #{selectedRecipeCard.recipe_code}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-gray-400 font-sans">WASH STYLE:</span>
                  <strong>{selectedRecipeCard.recipe_name}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400 font-sans">LIQUOR RATIO:</span>
                  <span>{selectedRecipeCard.liquor_ratio}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400 font-sans">BIO-ENZYME DOSAGE:</span>
                  <span className="font-bold text-emerald-600">{selectedRecipeCard.enzyme_grams_per_piece} g/pc</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400 font-sans">PUMICE STONES:</span>
                  <span>{selectedRecipeCard.pumice_stone_kg_per_100pcs} kg per 100 jeans</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400 font-sans">TEMPERATURE:</span>
                  <span>{selectedRecipeCard.water_temperature_c} °C</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400 font-sans">CYCLE DURATION:</span>
                  <span className="font-bold">{selectedRecipeCard.cycle_duration_mins} Minutes</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400 font-sans">SOFTENER:</span>
                  <span>{selectedRecipeCard.softener_type}</span>
                </div>
              </div>

              {selectedRecipeCard.technician_notes && (
                <div className="border-t border-gray-200 dark:border-neutral-800 pt-2 text-[11px] font-sans text-gray-600 dark:text-neutral-300">
                  <strong>Notes:</strong> {selectedRecipeCard.technician_notes}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => window.print()}
                className="w-full py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print Drum Card
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
