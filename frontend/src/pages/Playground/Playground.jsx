import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import {
  MdKeyboardArrowDown as ChevronDownIcon,
  MdOutlineInsertDriveFile as DocumentTextIcon,
  MdClose as XMarkIcon,
  MdBarChart as ChartBarIcon,
  MdScatterPlot as ScatterPlotIcon,
  MdTableChart as TableIcon,
  MdPieChart as PieChartIcon,
  MdShowChart as LineChartIcon
} from 'react-icons/md';
import Select from "react-select";
import { Bar, Line, Pie, Scatter } from 'react-chartjs-2';
import { Chart, registerables } from 'chart.js';
import { Toaster, toast } from 'sonner';

import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';

Chart.register(...registerables);

// ============================================================================
// Static configuration
// ============================================================================

const visualizationOptions = [
  { value: 'preview', label: 'Preview', icon: <TableIcon className="w-4 h-4 mr-2" /> },
  { value: 'stats', label: 'Statistics', icon: <TableIcon className="w-4 h-4 mr-2" /> },
  { value: 'correlation', label: 'Correlation', icon: <TableIcon className="w-4 h-4 mr-2" /> },
  { value: 'histogram', label: 'Histogram', icon: <ChartBarIcon className="w-4 h-4 mr-2" /> },
  { value: 'bar', label: 'Bar Chart', icon: <ChartBarIcon className="w-4 h-4 mr-2" /> },
  { value: 'scatter', label: 'Scatter Plot', icon: <ScatterPlotIcon className="w-4 h-4 mr-2" /> },
  { value: 'pie', label: 'Pie Chart', icon: <PieChartIcon className="w-4 h-4 mr-2" /> },
  { value: 'line', label: 'Line Chart', icon: <LineChartIcon className="w-4 h-4 mr-2" /> }
];

const rowCountOptions = [
  { value: 5, label: '5 rows' },
  { value: 10, label: '10 rows' },
  { value: 25, label: '25 rows' },
  { value: 50, label: '50 rows' },
  { value: 100, label: '100 rows' }
];

const modelOptions = {
  classification: {
    'RandomForestClassifier': {
      displayName: 'Random Forest Classifier',
      parameters: {
        n_estimators: { type: 'number', value: 100, min: 1, max: 1000 },
        max_depth: { type: 'number', value: '', min: 1, max: 20, placeholder: 'None' },
        min_samples_split: { type: 'number', value: 2, min: 2, max: 20 },
        min_samples_leaf: { type: 'number', value: 1, min: 1, max: 20 },
        criterion: { type: 'select', value: 'gini', options: ['gini', 'entropy'] }
      },
    },
    'KNeighborsClassifier': {
      displayName: 'K-Nearest Neighbors Classifier',
      parameters: {
        n_neighbors: { type: 'number', value: 5, min: 1, max: 50 },
        weights: { type: 'select', value: 'uniform', options: ['uniform', 'distance'] },
        algorithm: { type: 'select', value: 'auto', options: ['auto', 'ball_tree', 'kd_tree', 'brute'] }
      },
    },
    'DecisionTreeClassifier': {
      displayName: 'Decision Tree Classifier',
      parameters: {
        max_depth: { type: 'number', value: '', min: 1, max: 20, placeholder: 'None' },
        min_samples_split: { type: 'number', value: 2, min: 2, max: 20 },
        min_samples_leaf: { type: 'number', value: 1, min: 1, max: 20 },
        criterion: { type: 'select', value: 'gini', options: ['gini', 'entropy'] }
      },
    },
    'LogisticRegression': {
      displayName: 'Logistic Regression',
      parameters: {
        C: { type: 'number', value: 1.0, min: 0.01, max: 10, step: 0.01 },
        penalty: { type: 'select', value: 'l2', options: ['l2', 'l1', 'elasticnet', 'none'] },
        solver: { type: 'select', value: 'lbfgs', options: ['lbfgs', 'liblinear', 'newton-cg', 'sag', 'saga'] },
        max_iter: { type: 'number', value: 100, min: 50, max: 1000 }
      },
    },
    'SVC': {
      displayName: 'Support Vector Classifier',
      parameters: {
        C: { type: 'number', value: 1.0, min: 0.01, max: 10, step: 0.01 },
        kernel: { type: 'select', value: 'rbf', options: ['linear', 'poly', 'rbf', 'sigmoid'] },
        gamma: { type: 'select', value: 'scale', options: ['scale', 'auto'] }
      },
    }
  },
  regression: {
    'RandomForestRegressor': {
      displayName: 'Random Forest Regressor',
      parameters: {
        n_estimators: { type: 'number', value: 100, min: 1, max: 1000 },
        max_depth: { type: 'number', value: '', min: 1, max: 20, placeholder: 'None' },
        min_samples_split: { type: 'number', value: 2, min: 2, max: 20 },
        min_samples_leaf: { type: 'number', value: 1, min: 1, max: 20 }
      },
    },
    'KNeighborsRegressor': {
      displayName: 'K-Nearest Neighbors Regressor',
      parameters: {
        n_neighbors: { type: 'number', value: 5, min: 1, max: 50 },
        weights: { type: 'select', value: 'uniform', options: ['uniform', 'distance'] },
        algorithm: { type: 'select', value: 'auto', options: ['auto', 'ball_tree', 'kd_tree', 'brute'] }
      },
    },
    'DecisionTreeRegressor': {
      displayName: 'Decision Tree Regressor',
      parameters: {
        max_depth: { type: 'number', value: '', min: 1, max: 20, placeholder: 'None' },
        min_samples_split: { type: 'number', value: 2, min: 2, max: 20 },
        min_samples_leaf: { type: 'number', value: 1, min: 1, max: 20 }
      },
    },
    'LinearRegression': {
      displayName: 'Linear Regression',
      parameters: {},
    },
    'Ridge': {
      displayName: 'Ridge Regression',
      parameters: {
        alpha: { type: 'number', value: 1.0, min: 0.01, max: 10, step: 0.01 }
      },
    },
    'SVR': {
      displayName: 'Support Vector Regressor',
      parameters: {
        C: { type: 'number', value: 1.0, min: 0.01, max: 10, step: 0.01 },
        kernel: { type: 'select', value: 'rbf', options: ['linear', 'poly', 'rbf', 'sigmoid'] },
        epsilon: { type: 'number', value: 0.1, min: 0.01, max: 1, step: 0.01 }
      },
    }
  }
};

// ============================================================================
// Helper components
// ============================================================================

/**
 * Confusion matrix rendered as a color-graded heatmap.
 * Diagonal cells (correct predictions) are green-graded by count;
 * off-diagonal cells (errors) are red-graded by count.
 * The intensity scales linearly with the max cell value in the matrix.
 */
const ConfusionMatrix = ({ matrix, labels }) => {
  if (!matrix || !labels) return null;

  // Find the max cell value across the whole matrix for color scaling
  const maxCell = Math.max(...matrix.flatMap(row => row), 1);

  const getCellStyle = (value, isDiagonal) => {
    // Normalize 0..1 — use a floor so 0 stays nearly white
    const intensity = value / maxCell;
    const alpha = 0.1 + intensity * 0.75;   // range 0.10 → 0.85
    const color = isDiagonal
      ? `rgba(34, 197, 94, ${alpha})`    // green-500
      : `rgba(239, 68, 68, ${alpha})`;   // red-500
    return { backgroundColor: color };
  };

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border border-gray-300">
        <thead>
          <tr>
            <th className="border border-gray-300 p-2 bg-gray-100 text-xs text-gray-600">
              Actual ↓ / Predicted →
            </th>
            {labels.map((label, i) => (
              <th key={i} className="border border-gray-300 p-2 bg-gray-100 text-sm font-medium text-gray-700">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={i}>
              <td className="border border-gray-300 p-2 bg-gray-100 text-sm font-medium text-gray-700">
                {labels[i]}
              </td>
              {row.map((cell, j) => (
                <td
                  key={j}
                  className="border border-gray-300 p-3 text-center text-sm font-medium text-gray-900"
                  style={getCellStyle(cell, i === j)}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/**
 * Correlation matrix rendered as a heatmap grid.
 * Values range from -1 (deep red) to +1 (deep green), 0 = white.
 * The diagonal is highlighted with a subtle blue tint.
 */
const CorrelationHeatmap = ({ matrix }) => {
  if (!matrix || Object.keys(matrix).length === 0) {
    return <div className="text-center py-4 text-sm text-gray-500">No correlation data available</div>;
  }

  const columns = Object.keys(matrix);

  // Map a correlation value (-1..1) to an rgba background color
  const getCellStyle = (value) => {
    if (value === '' || value === null || value === undefined || isNaN(value)) {
      return { backgroundColor: '#f3f4f6', color: '#9ca3af' };   // gray-100 / gray-400
    }
    const v = parseFloat(value);
    // Positive → green, Negative → red. Intensity scales with |v|.
    if (v >= 0) {
      return { backgroundColor: `rgba(34, 197, 94, ${0.08 + v * 0.7})`, color: v > 0.5 ? '#ffffff' : '#111827' };
    } else {
      return { backgroundColor: `rgba(239, 68, 68, ${0.08 + Math.abs(v) * 0.7})`, color: Math.abs(v) > 0.5 ? '#ffffff' : '#111827' };
    }
  };

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border border-gray-200 text-sm">
        <thead>
          <tr>
            <th className="border border-gray-200 p-2 bg-gray-100"></th>
            {columns.map(col => (
              <th key={col} className="border border-gray-200 p-2 bg-gray-100 text-xs font-medium text-gray-700 truncate max-w-[100px]">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map(rowCol => (
            <tr key={rowCol}>
              <td className="border border-gray-200 p-2 bg-gray-100 text-xs font-medium text-gray-700 truncate max-w-[120px]">
                {rowCol}
              </td>
              {columns.map(colCol => {
                const raw = matrix[rowCol]?.[colCol];
                const value = raw === '' ? null : parseFloat(raw);
                return (
                  <td
                    key={`${rowCol}-${colCol}`}
                    className="border border-gray-200 p-2 text-center text-xs font-mono"
                    style={getCellStyle(raw)}
                    title={`${rowCol} × ${colCol}: ${raw === '' ? 'N/A' : raw}`}
                  >
                    {raw === '' || raw === null || raw === undefined
                      ? '—'
                      : typeof value === 'number'
                        ? value.toFixed(2)
                        : raw}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};


/**
 * Horizontal bar showing the train/test split, optionally followed by a
 * per-class distribution table for classification tasks.
 */
const SplitVisualization = ({ splitInfo }) => {
  if (!splitInfo) return null;

  const { train_count, test_count, total_count, test_size, stratified, class_distribution } = splitInfo;
  if (!total_count) return null;

  const trainPct = (train_count / total_count) * 100;
  const testPct = (test_count / total_count) * 100;

  // Sort class labels so ordering is deterministic (numeric first, then alpha)
  const classKeys = Object.keys(class_distribution || {}).sort((a, b) => {
    const na = Number(a), nb = Number(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
  const hasClassTable = classKeys.length > 0;

  return (
    <div className="bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)]">
      {/* Split bar */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-[var(--color-gray-700)]">Train/Test Split</span>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--color-primary-100)] text-[var(--color-primary-800)]">
            test_size = {test_size}
          </span>
          {stratified && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
              Stratified
            </span>
          )}
        </div>
        <span className="text-xs text-[var(--color-gray-500)]">
          {total_count.toLocaleString()} rows total
        </span>
      </div>

      <div className="w-full h-8 rounded-md overflow-hidden flex border border-[var(--color-gray-300)]">
        <div
          className="bg-[var(--color-primary-500)] text-white text-xs font-medium flex items-center justify-center"
          style={{ width: `${trainPct}%` }}
          title={`Train: ${train_count.toLocaleString()} rows`}
        >
          {trainPct >= 15 && (
            <span>
              Train {trainPct.toFixed(1)}% ({train_count.toLocaleString()})
            </span>
          )}
        </div>
        <div
          className="bg-[var(--color-accent-500)] text-white text-xs font-medium flex items-center justify-center"
          style={{ width: `${testPct}%` }}
          title={`Test: ${test_count.toLocaleString()} rows`}
        >
          {testPct >= 15 && (
            <span>
              Test {testPct.toFixed(1)}% ({test_count.toLocaleString()})
            </span>
          )}
        </div>
      </div>

      {/* Class distribution table (classification only) */}
      {hasClassTable && (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-[var(--color-gray-200)] text-sm">
            <thead className="bg-[var(--color-gray-100)]">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Class</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Train</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Test</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Total</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">% of Dataset</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-[var(--color-gray-200)]">
              {classKeys.map(label => {
                const row = class_distribution[label];
                const pct = total_count > 0 ? (row.total / total_count) * 100 : 0;
                return (
                  <tr key={label}>
                    <td className="px-4 py-2 font-medium text-[var(--color-gray-700)]">{label}</td>
                    <td className="px-4 py-2 text-right text-[var(--color-gray-600)]">{row.train.toLocaleString()}</td>
                    <td className="px-4 py-2 text-right text-[var(--color-gray-600)]">{row.test.toLocaleString()}</td>
                    <td className="px-4 py-2 text-right text-[var(--color-gray-600)]">{row.total.toLocaleString()}</td>
                    <td className="px-4 py-2 text-right text-[var(--color-gray-600)]">{pct.toFixed(2)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-[var(--color-gray-500)]">
            Per-class distribution across train and test. With stratification enabled,
            these proportions should closely mirror each other.
          </p>
        </div>
      )}
    </div>
  );
};

/**
 * Small card used in the metrics grid.
 * If `value` is null/undefined, renders a subtle "N/A" instead of a number.
 */
const MetricCard = ({ label, value, format = 'number', hint }) => {
  let display;
  if (value === null || value === undefined || isNaN(value)) {
    display = '—';
  } else if (format === 'percent') {
    display = (value * 100).toFixed(2) + '%';
  } else if (format === 'fixed4') {
    display = Number(value).toFixed(4);
  } else {
    display = Number(value).toFixed(4);
  }

  return (
    <div className="bg-white p-4 rounded-lg border border-[var(--color-gray-200)] shadow-sm">
      <p className="text-xs text-[var(--color-gray-500)] mb-1">{label}</p>
      <p className="text-xl font-semibold text-[var(--color-gray-800)]">{display}</p>
      {hint && <p className="text-[10px] text-[var(--color-gray-400)] mt-1">{hint}</p>}
    </div>
  );
};

// ============================================================================
// Main component
// ============================================================================

const Playground = () => {
  const [dataset, setDataset] = useState(null);
  const [fileName, setFileName] = useState('');
  const [fileDisplayName, setFileDisplayName] = useState('');
  const [accuracyScore, setAccuracyScore] = useState({});
  const [columns, setColumns] = useState([]);
  const [previewData, setPreviewData] = useState([]);
  const [previewRowCount, setPreviewRowCount] = useState(5);
  const [columnTypes, setColumnTypes] = useState({});
  const [targetType, setTargetType] = useState(null);
  const [datasetStats, setDatasetStats] = useState({});
  const [showVisualization, setShowVisualization] = useState('preview');
  const [selectedColumn, setSelectedColumn] = useState(null);
  const [selectedColumn2, setSelectedColumn2] = useState(null);
  const [chartData, setChartData] = useState(null);
  const [correlationMatrix, setCorrelationMatrix] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const [formData, setFormData] = useState({
    features: [],
    target_column: null,
    encoder: 'LabelEncoder',
    scaler: 'StandardScaler',
    missing_value_strategy: 'mean',   // 'mean' | 'median'
    test_size: 0.25,
    random_state: 42,
    stratify: false,
    model_type: null,
    parameters: {},
  });
  const [results, setResults] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [featureImportance, setFeatureImportance] = useState({});
  const [confusionMatrix, setConfusionMatrix] = useState(null);
  const [predictionsVsActual, setPredictionsVsActual] = useState(null);
  const [classificationReport, setClassificationReport] = useState(null);
  const [rocCurve, setRocCurve] = useState(null);
  const [splitInfo, setSplitInfo] = useState(null);
  const [columnTypeOverrides, setColumnTypeOverrides] = useState({});


  const API_URL = import.meta.env.VITE_API_URL;
  const accessToken = localStorage.getItem('access');
  const navigate = useNavigate();

  // --------------------------------------------------------------------------
  // Preview fetch — takes the file explicitly to avoid stale-closure bugs
  // --------------------------------------------------------------------------
  const fetchPreviewData = async (file, rowCount) => {
    if (!file) return;
    setIsLoadingStats(true);
    setIsLoadingPreview(true);
    try {
      const fd = new FormData();
      fd.append('dataset', file);
      fd.append('row_count', rowCount);

      const response = await axios.post(`${API_URL}/file/dataset-preview/`, fd, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'Authorization': `Bearer ${accessToken}`,
        }
      });

      const {
        data = [],
        columns = [],
        column_types = {},
        stats = {},
        correlation = {}
      } = response.data;

      setPreviewData(data);
      setColumns(columns);
      setColumnTypes(column_types);
      setDatasetStats(stats);
      setCorrelationMatrix(correlation);
    } catch (err) {
      setError(`Failed to load preview: ${err.message}`);
    } finally {
      setIsLoadingPreview(false);
      setIsLoadingStats(false);
    }
  };

    /**
   * Set or clear a column type override. Passing 'auto' removes the override
   * so the backend's infer_feature_type decides. Passing 'numeric' or
   * 'categorical' pins that column's treatment.
   */
  const handleColumnTypeOverride = (colName, newType) => {
    setColumnTypeOverrides(prev => {
      const next = { ...prev };
      if (newType === 'auto') {
        delete next[colName];
      } else {
        next[colName] = newType;
      }
      return next;
    });
  };

  const handleRowCountChange = (option) => {
    setPreviewRowCount(option.value);
    fetchPreviewData(dataset, option.value);
  };

  // --------------------------------------------------------------------------
  // Chart data generation (dataset-level visualizations)
  // --------------------------------------------------------------------------
  const generateChartData = (type, column, column2 = null) => {
    if (!column || !previewData.length) return null;

    const col1Type = columnTypes[column];

    if (type === 'pie' && col1Type !== 'categorical' && col1Type !== 'numeric-categorical') {
      return null;
    }
    if (type === 'histogram' && col1Type !== 'numeric') {
      return null;
    }

    const numericValues = previewData
      .map(row => parseFloat(row[column]))
      .filter(val => !isNaN(val));

    if (!numericValues.length && type !== 'pie') return null;

    if (type === 'pie') {
      const pieLabels = previewData.map(row => row[column]).slice(0, numericValues.length || previewData.length);
      const valueCounts = {};
      pieLabels.forEach(label => {
        valueCounts[label] = (valueCounts[label] || 0) + 1;
      });
      return {
        labels: Object.keys(valueCounts),
        datasets: [{
          data: Object.values(valueCounts),
          backgroundColor: [
            'rgba(255, 99, 132, 0.7)',
            'rgba(54, 162, 235, 0.7)',
            'rgba(255, 206, 86, 0.7)',
            'rgba(75, 192, 192, 0.7)',
            'rgba(153, 102, 255, 0.7)',
          ],
          borderWidth: 1
        }]
      };
    }

    let numericValues2 = [];
    if (column2) {
      numericValues2 = previewData
        .map(row => parseFloat(row[column2]))
        .filter(val => !isNaN(val));
    }

    switch (type) {
      case 'histogram':
        return {
          labels: Array.from({ length: 10 }, (_, i) => `Bin ${i + 1}`),
          datasets: [{
            label: column,
            data: numericValues,
            backgroundColor: 'rgba(79, 70, 229, 0.7)',
            borderColor: 'rgba(79, 70, 229, 1)',
            borderWidth: 1
          }]
        };

      case 'bar':
        if (column2) {
          return {
            labels: previewData.map((_, i) => `Row ${i + 1}`).slice(0, Math.min(numericValues.length, numericValues2.length)),
            datasets: [
              {
                label: column,
                data: numericValues.slice(0, numericValues2.length),
                backgroundColor: 'rgba(54, 162, 235, 0.7)',
                borderColor: 'rgba(54, 162, 235, 1)',
                borderWidth: 1
              },
              {
                label: column2,
                data: numericValues2.slice(0, numericValues.length),
                backgroundColor: 'rgba(255, 99, 132, 0.7)',
                borderColor: 'rgba(255, 99, 132, 1)',
                borderWidth: 1
              }
            ]
          };
        } else {
          return {
            labels: previewData.map((_, i) => `Row ${i + 1}`).slice(0, numericValues.length),
            datasets: [{
              label: column,
              data: numericValues,
              backgroundColor: 'rgba(54, 162, 235, 0.7)',
              borderColor: 'rgba(54, 162, 235, 1)',
              borderWidth: 1
            }]
          };
        }

      case 'scatter':
        if (column2) {
          return {
            datasets: [{
              label: `${column} vs ${column2}`,
              data: numericValues.map((value, index) => ({
                x: value,
                y: numericValues2[index] || 0
              })),
              backgroundColor: 'rgba(255, 99, 132, 0.7)',
              pointRadius: 6
            }]
          };
        } else {
          return {
            datasets: [{
              label: column,
              data: numericValues.map((value, index) => ({ x: index, y: value })),
              backgroundColor: 'rgba(255, 99, 132, 0.7)',
              pointRadius: 6
            }]
          };
        }

      case 'line':
        if (column2) {
          return {
            labels: previewData.map((_, i) => `Row ${i + 1}`).slice(0, Math.min(numericValues.length, numericValues2.length)),
            datasets: [
              {
                label: column,
                data: numericValues.slice(0, numericValues2.length),
                borderColor: 'rgba(54, 162, 235, 1)',
                backgroundColor: 'rgba(54, 162, 235, 0.1)',
                tension: 0.1,
                fill: true
              },
              {
                label: column2,
                data: numericValues2.slice(0, numericValues.length),
                borderColor: 'rgba(255, 99, 132, 1)',
                backgroundColor: 'rgba(255, 99, 132, 0.1)',
                tension: 0.1,
                fill: true
              }
            ]
          };
        } else {
          return {
            labels: previewData.map((_, i) => `Row ${i + 1}`).slice(0, numericValues.length),
            datasets: [{
              label: column,
              data: numericValues,
              borderColor: 'rgba(54, 162, 235, 1)',
              backgroundColor: 'rgba(54, 162, 235, 0.1)',
              tension: 0.1,
              fill: true
            }]
          };
        }

      default:
        return null;
    }
  };

  const handleColumnSelect = (column) => {
    const colType = columnTypes[column];

    switch (showVisualization) {
      case 'histogram':
        if (colType !== 'numeric') return;
        break;
      case 'pie':
        if (colType !== 'categorical' && colType !== 'numeric-categorical') return;
        break;
      default:
        break;
    }

    setSelectedColumn(column);
    setChartData(generateChartData(showVisualization, column, selectedColumn2));
  };

  const handleColumn2Select = (column) => {
    setSelectedColumn2(column);
    setChartData(generateChartData(showVisualization, selectedColumn, column));
  };

  // --------------------------------------------------------------------------
  // Lifecycle
  // --------------------------------------------------------------------------
  useEffect(() => {
    document.title = 'Playground';

    if (!dataset) {
      setDatasetStats({});
      return;
    }
    fetchPreviewData(dataset, previewRowCount);
  }, [dataset, previewRowCount]);

  const handleDatasetUpload = async (e) => {
    const uploadedDataset = e.target.files[0];
    if (!uploadedDataset) return;

    setDataset(uploadedDataset);
    setFileName(uploadedDataset.name);
    setFileDisplayName(uploadedDataset.name.replace(/\.[^/.]+$/, ""));
    setTargetType(null);
    setDatasetStats({});
    setAccuracyScore({});
    setColumnTypeOverrides({});
    setFormData(prev => ({
      ...prev,
      target_column: '',
      features: []
    }));
    fetchPreviewData(uploadedDataset, previewRowCount);
  };

  const removeDataset = () => {
    setDataset(null);
    setFileName('');
    setFileDisplayName('');
    setColumns([]);
    setPreviewData([]);
    setColumnTypes({});
    setTargetType(null);
    setDatasetStats(null);
    setResults(null);
    setAccuracyScore({});
    setFeatureImportance(null);
    setConfusionMatrix(null);
    setClassificationReport(null);
    setRocCurve(null);
    setPredictionsVsActual(null);
    setSplitInfo(null);
    setColumnTypeOverrides({});
    setFormData(prev => ({
      ...prev,
      target_column: '',
      features: [],
      model_type: null,
      parameters: {}
    }));
  };

  // --------------------------------------------------------------------------
  // Form handlers
  // --------------------------------------------------------------------------
  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]:
        type === 'checkbox'
          ? checked
          : name === 'test_size'
            ? parseFloat(value)
            : value
    }));
  };

  const handleFeatureSelect = (selectedOptions) => {
    setFormData(prev => ({
      ...prev,
      features: selectedOptions.map(opt => opt.value)
    }));
  };

  const handleTargetSelect = (e) => {
    const target = e.target.value;
    setFormData(prev => ({ ...prev, target_column: target }));

    const targetValues = previewData.map(row => row[target]);
    const normalizedValues = targetValues.map(val => String(val).trim());
    const uniqueValues = Array.from(new Set(normalizedValues));
    const uniqueLabels = new Set(targetValues);

    if (uniqueLabels.size < 2) {
      toast.warning("⚠️ The selected target column contains only one class (e.g., only 0). Please choose a target with at least two classes.");
      return;
    }

    const isBinary = uniqueValues.length === 2 && uniqueValues.every(val => ['0', '1'].includes(val));

    if (uniqueValues.length < 2) {
      toast.warning("⚠️ Model training will fail: The selected target column has only one unique value.");
      setTargetType(null);
      return;
    }

    if (isBinary) {
      setTargetType('classification');
    } else if (columnTypes[target] === 'numeric') {
      setTargetType('regression');
    } else if (columnTypes[target] === 'categorical') {
      setTargetType('classification');
    } else {
      setTargetType(null);
    }

    setFormData(prev => ({ ...prev, model_type: '', parameters: {} }));
  };

  const handleParameterChange = (paramName, value) => {
    setFormData(prev => ({
      ...prev,
      parameters: {
        ...prev.parameters,
        [paramName]: value === '' ? '' : value
      }
    }));
  };

  useEffect(() => {
    if (formData.model_type && targetType) {
      let paramsConfig = {};
      if (targetType === 'classification' && modelOptions.classification[formData.model_type]) {
        paramsConfig = modelOptions.classification[formData.model_type].parameters;
      } else if (targetType === 'regression' && modelOptions.regression[formData.model_type]) {
        paramsConfig = modelOptions.regression[formData.model_type].parameters;
      } else if (targetType === 'both') {
        if (modelOptions.classification[formData.model_type]) {
          paramsConfig = modelOptions.classification[formData.model_type].parameters;
        } else if (modelOptions.regression[formData.model_type]) {
          paramsConfig = modelOptions.regression[formData.model_type].parameters;
        }
      }
      const initialParams = {};
      Object.entries(paramsConfig).forEach(([key, config]) => {
        initialParams[key] = config.value;
      });
      setFormData(prev => ({ ...prev, parameters: initialParams }));
    }
  }, [formData.model_type, targetType]);

  const getModelOptions = () => {
    if (!targetType) return [];
    if (targetType === 'classification') {
      return Object.entries(modelOptions.classification).map(([key, config]) => ({
        value: key,
        label: config.displayName
      }));
    } else if (targetType === 'regression') {
      return Object.entries(modelOptions.regression).map(([key, config]) => ({
        value: key,
        label: config.displayName
      }));
    } else if (targetType === 'both') {
      const cls = Object.entries(modelOptions.classification).map(([key, config]) => ({
        value: key,
        label: `${config.displayName} (Classification)`
      }));
      const reg = Object.entries(modelOptions.regression).map(([key, config]) => ({
        value: key,
        label: `${config.displayName} (Regression)`
      }));
      return [...cls, ...reg];
    }
    return [];
  };

  const getCurrentModelParameters = () => {
    if (!formData.model_type || !targetType) return {};
    if (targetType === 'classification') {
      return modelOptions.classification[formData.model_type]?.parameters || {};
    } else if (targetType === 'regression') {
      return modelOptions.regression[formData.model_type]?.parameters || {};
    } else if (targetType === 'both') {
      return modelOptions.classification[formData.model_type]?.parameters ||
             modelOptions.regression[formData.model_type]?.parameters || {};
    }
    return {};
  };

  const handleBlur = (paramName) => {
    if (formData.parameters[paramName] === '') {
      setFormData(prev => ({
        ...prev,
        parameters: {
          ...prev.parameters,
          [paramName]: getCurrentModelParameters()[paramName].value
        }
      }));
    }
  };

  // --------------------------------------------------------------------------
  // Train
  // --------------------------------------------------------------------------
  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setResults(null);
    setAccuracyScore({});
    setFeatureImportance(null);
    setConfusionMatrix(null);
    setClassificationReport(null);
    setRocCurve(null);
    setSplitInfo(null);
    setPredictionsVsActual(null);

    try {
      const formDataToSend = new FormData();
      formDataToSend.append('dataset', dataset);
      formDataToSend.append('name', fileDisplayName);

            const config = {
        ...formData,
        problem_type: targetType === 'both'
          ? (formData.model_type in modelOptions.classification ? 'classification' : 'regression')
          : targetType,
        // Only overrides that actually differ from auto are sent.
        column_type_overrides: columnTypeOverrides
      };

      if (!config.target_column || config.features.length === 0) {
        throw new Error('Target column and features must be specified');
      }

      formDataToSend.append('config', JSON.stringify(config));

      const response = await axios.post(`${API_URL}/file/train/`, formDataToSend, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'Authorization': `Bearer ${accessToken}`,
        }
      });

      setResults(response.data);

      const isRegression = response.data.config?.problem_type === 'regression' ||
                          formData.model_type in modelOptions.regression;

      const accuracyData = response.data.accuracy || {};

      setAccuracyScore({
        accuracy: isRegression
          ? (accuracyData.r2_score || 0)
          : (accuracyData.accuracy_score || 0),
        isRegression,
        mse: accuracyData.mean_squared_error,
        mae: accuracyData.mean_absolute_error,
        rmse: accuracyData.root_mean_squared_error,
        precision: accuracyData.precision,
        recall: accuracyData.recall,
        f1: accuracyData.f1_score
      });

      // Feature importance
      if (accuracyData.feature_importance?.values?.some(v => v !== 0)) {
        setFeatureImportance({
          labels: accuracyData.feature_importance.labels || response.data.config?.features || [],
          values: accuracyData.feature_importance.values
        });
      }

      // Confusion matrix
      if (!isRegression && accuracyData.confusion_matrix) {
        setConfusionMatrix({
          matrix: accuracyData.confusion_matrix.matrix,
          labels: accuracyData.confusion_matrix.labels
        });
      }

      // Classification report table
      if (!isRegression && accuracyData.classification_report) {
        setClassificationReport(accuracyData.classification_report);
      }

      // ROC / AUC curve (binary classification only — backend omits otherwise)
      if (!isRegression && accuracyData.roc_curve) {
        setRocCurve(accuracyData.roc_curve);
      }

      // Actual vs Predicted pairs (regression only)
      if (isRegression && Array.isArray(accuracyData.predictions_vs_actual)) {
        setPredictionsVsActual(accuracyData.predictions_vs_actual);
      }

      // Train/test split info
      if (accuracyData.split_info) {
        setSplitInfo(accuracyData.split_info);
      }

    } catch (err) {
      setError(err.response?.data?.error ||
              err.response?.data?.details ||
              err.response?.data?.message ||
              err.message ||
              'Error training model');
      console.log(error);
      toast.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  // --------------------------------------------------------------------------
  // Save
  // --------------------------------------------------------------------------
  const handleSaveModel = async () => {
    try {
      if (!results) {
        toast.error('No trained model to save. Please train a model first.');
        return;
      }

      const accuracyData = results.accuracy;
      const isRegression = results.config?.problem_type === 'regression';

      let accuracyValue;
      if (isRegression) {
        accuracyValue = accuracyData.r2_score || 0;
      } else {
        accuracyValue = accuracyData.accuracy_score || 0;
      }
      accuracyValue = Math.round(accuracyValue * 10000) / 10000;

      const payload = {
        name: results.name,
        model_cache_key: results.model_cache_key,
        encoder_cache_key: results.encoder_cache_key,
        scaler_cache_key: results.scaler_cache_key,
        target_encoder_cache_key: results.target_encoder_cache_key,
        dataset: results.dataset,
        accuracy: accuracyValue,
        config: results.config
      };

      const response = await axios.post(`${API_URL}/file/save/`, payload, {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`,
        }
      });

      toast.success('Model saved successfully');
      navigate('/models');
    } catch (err) {
      const errorMessage = err.response?.data?.error ||
                          err.response?.data?.details ||
                          err.message ||
                          'Error saving model';
      setError(errorMessage);
      toast.error(errorMessage);
    }
  };

  // --------------------------------------------------------------------------
  // Derived
  // --------------------------------------------------------------------------
  const featureOptions = columns.map(col => ({
    value: col,
    label: col,
    isDisabled: col === formData.target_column
  }));

  const getFilteredColumns = () => {
    switch (showVisualization) {
      case 'histogram':
        return columns.filter(col => columnTypes[col] === 'numeric');
      case 'pie':
        return columns.filter(col => columnTypes[col] === 'categorical' || columnTypes[col] === 'numeric-categorical');
      default:
        return columns;
    }
  };

  const renderVisualization = () => {
    if (!showVisualization) return null;

    if (showVisualization !== 'preview' && showVisualization !== 'stats' && showVisualization !== 'correlation' && !chartData) {
      return <div className="text-center py-8 text-gray-500">Select a valid column for this visualization</div>;
    }

    const commonOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        title: {
          display: true,
          text: selectedColumn2 ? `${selectedColumn} vs ${selectedColumn2}` :
                `${selectedColumn} ${showVisualization.charAt(0).toUpperCase() + showVisualization.slice(1)}`,
          font: { size: 16 }
        },
        legend: { position: 'top' },
        tooltip: {
          callbacks: {
            label: function(context) {
              let label = context.dataset.label || '';
              if (label) label += ': ';
              if (context.parsed.y !== undefined) {
                label += context.parsed.y.toFixed(4);
              } else if (context.parsed !== undefined) {
                label += context.parsed.toFixed(4);
              }
              return label;
            }
          }
        }
      }
    };

    switch (showVisualization) {
      case 'histogram':
        return (
          <div className="h-96">
            <Bar data={chartData} options={{ ...commonOptions, scales: { y: { beginAtZero: true } } }} />
          </div>
        );

      case 'bar':
        return (
          <div className="h-96">
            <Bar data={chartData} options={{ ...commonOptions, scales: { y: { beginAtZero: true } } }} />
          </div>
        );

      case 'scatter':
        return (
          <div className="h-96">
            <Scatter
              data={chartData}
              options={{
                ...commonOptions,
                scales: {
                  x: { title: { display: true, text: selectedColumn2 ? selectedColumn : 'Index' }, beginAtZero: false },
                  y: { title: { display: true, text: selectedColumn2 ? selectedColumn2 : selectedColumn }, beginAtZero: false }
                }
              }}
            />
          </div>
        );

      case 'pie':
        return (
          <div className="h-96">
            <Pie data={chartData} options={commonOptions} />
          </div>
        );

      case 'line':
        return (
          <div className="h-96">
            <Line data={chartData} options={{ ...commonOptions, scales: { y: { beginAtZero: false } } }} />
          </div>
        );

      default:
        return null;
    }
  };

  // ==========================================================================
  // Render
  // ==========================================================================
  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-[var(--color-primary-50)] to-[var(--color-gray-50)]">
      <Toaster richColors position="top-right" />
      <Navbar />

      <main className="flex-grow container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-3xl font-bold text-[var(--color-gray-900)] mb-2">Advanced ML Playground</h1>
          <p className="text-[var(--color-gray-600)] mb-6">Upload your dataset and configure the machine learning pipeline with advanced options</p>

          {/* ================================================================
              STEP 1 — Upload
             ================================================================ */}
          <div className="bg-white rounded-xl shadow-md p-6 mb-8 border border-[var(--color-gray-200)]">
            <h2 className="text-xl font-semibold text-[var(--color-gray-900)] mb-4 flex items-center">
              <span className="bg-[var(--color-primary-100)] text-[var(--color-primary-800)] rounded-full w-6 h-6 flex items-center justify-center mr-2 text-sm">1</span>
              Upload Dataset
            </h2>

            <div className="space-y-4">
              <div className="flex flex-col space-y-2">
                <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Project Name</label>
                <input
                  type="text"
                  value={fileDisplayName}
                  onChange={(e) => setFileDisplayName(e.target.value)}
                  className="block w-full pl-3 pr-3 py-2 border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] sm:text-sm rounded-md"
                  placeholder="Enter a name for your dataset"
                />
              </div>

              <div className="flex items-center justify-center w-full">
                <label className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-lg cursor-pointer
                  ${dataset ? 'border-[var(--color-primary-300)] bg-[var(--color-primary-50)]' : 'border-[var(--color-gray-300)] hover:border-[var(--color-primary-300)]'}`}>
                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <DocumentTextIcon className={`w-8 h-8 mb-3 ${dataset ? 'text-[var(--color-primary-600)]' : 'text-[var(--color-gray-400)]'}`} />
                    <p className={`mb-2 text-sm ${dataset ? 'text-[var(--color-primary-600)]' : 'text-[var(--color-gray-500)]'}`}>
                      <span className="font-semibold">Click to upload</span> or drag and drop
                    </p>
                    <p className="text-xs text-[var(--color-gray-500)]">CSV or Excel files</p>
                  </div>
                  <input type="file" accept=".csv,.xlsx,.xls" onChange={handleDatasetUpload} className="hidden" />
                </label>
              </div>

                            {/* ---------------- Column Types Panel ---------------- */}
              {dataset && columns.length > 0 && (
                <details
                  className="bg-[var(--color-gray-50)] rounded-lg border border-[var(--color-gray-200)]"
                  open={Object.keys(columnTypeOverrides).length > 0}
                >
                  <summary className="cursor-pointer px-4 py-3 flex items-center justify-between text-sm font-medium text-[var(--color-gray-700)] select-none">
                    <span className="flex items-center gap-2">
                      Column Types
                      {Object.keys(columnTypeOverrides).length > 0 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--color-primary-100)] text-[var(--color-primary-800)]">
                          {Object.keys(columnTypeOverrides).length} override
                          {Object.keys(columnTypeOverrides).length > 1 ? 's' : ''}
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-[var(--color-gray-500)]">
                      Auto-detect can be wrong — override any column here
                    </span>
                  </summary>

                  <div className="px-4 pb-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {columns.map(col => {
                        const autoType = columnTypes[col] || 'categorical';
                        const currentOverride = columnTypeOverrides[col] || 'auto';
                        const isOverridden = currentOverride !== 'auto';

                        return (
                          <div
                            key={col}
                            className={`p-2 rounded-md border ${
                              isOverridden
                                ? 'border-[var(--color-primary-300)] bg-[var(--color-primary-50)]'
                                : 'border-[var(--color-gray-200)] bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium text-[var(--color-gray-800)] truncate" title={col}>
                                  {col}
                                </div>
                                <div className="text-[10px] text-[var(--color-gray-500)]">
                                  auto: {autoType === 'numeric' ? 'Numeric' : 'Categorical'}
                                </div>
                              </div>
                              <select
                                value={currentOverride}
                                onChange={(e) => handleColumnTypeOverride(col, e.target.value)}
                                className="text-xs border border-[var(--color-gray-300)] rounded-md px-2 py-1 focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)]"
                              >
                                <option value="auto">Auto</option>
                                <option value="numeric">Numeric</option>
                                <option value="categorical">Categorical</option>
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-3 text-xs text-[var(--color-gray-500)]">
                      Overrides apply only to selected features. Column type determines encoding:
                      numeric → scaled; categorical → encoded with the chosen encoder.
                    </p>
                  </div>
                </details>
              )}

              {dataset && (
                <div className="flex items-center justify-between p-3 bg-[var(--color-primary-50)] rounded-lg">
                  <div className="flex items-center gap-2 flex-wrap">
                    <DocumentTextIcon className="w-5 h-5 text-[var(--color-primary-600)]" />
                    <span className="text-sm font-medium text-[var(--color-gray-700)] truncate max-w-xs">{fileName}</span>
                    {/* Dataset Row/Column Badge */}
                    {datasetStats && Object.keys(datasetStats).length > 0 && (
                      <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--color-primary-100)] text-[var(--color-primary-800)]">
                        {Number(Object.values(datasetStats)[0]?.[0] ?? 0).toLocaleString()} rows × {Object.keys(datasetStats).length} cols
                      </span>
                    )}
                  </div>
                  <button onClick={removeDataset} className="text-[var(--color-gray-400)] hover:text-[var(--color-gray-600)]">
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </div>
              )}

              {dataset && (
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <h3 className="text-sm font-medium text-gray-700">Data Visualization</h3>
                    <div className="flex space-x-2 flex-wrap gap-1">
                      {visualizationOptions.map(option => (
                        <button
                          key={option.value}
                          onClick={() => setShowVisualization(option.value)}
                          className={`flex items-center px-3 py-1 text-xs rounded-md ${
                            showVisualization === option.value
                              ? 'bg-primary-100 text-primary-800'
                              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                          }`}
                        >
                          {option.icon}
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {showVisualization !== 'preview' && showVisualization !== 'stats' && showVisualization !== 'correlation' && (
                    <div className="mb-4">
                      <h4 className="text-sm font-medium text-gray-700 mb-2">
                        {`Select ${['bar', 'scatter', 'line'].includes(showVisualization) ? '1 or 2' : '1'} column(s) for ${showVisualization}:`}
                      </h4>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 mb-4">
                        {getFilteredColumns().map(col => (
                          <button
                            key={col}
                            onClick={() => handleColumnSelect(col)}
                            className={`px-3 py-1 text-xs rounded-md ${
                              selectedColumn === col
                                ? 'bg-primary-600 text-white'
                                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                            }`}
                          >
                            {col}
                          </button>
                        ))}
                      </div>

                      {['bar', 'scatter', 'line'].includes(showVisualization) && selectedColumn && (
                        <div className="mt-2">
                          <h5 className="text-xs font-medium text-gray-600 mb-1">Select second column (optional):</h5>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                            {getFilteredColumns().filter(col => col !== selectedColumn).map(col => (
                              <button
                                key={col}
                                onClick={() => handleColumn2Select(col)}
                                className={`px-3 py-1 text-xs rounded-md ${
                                  selectedColumn2 === col
                                    ? 'bg-primary-600 text-white'
                                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                }`}
                              >
                                {col}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                        {renderVisualization()}
                      </div>
                    </div>
                  )}

                  {showVisualization === 'preview' && (
                    <div className="mb-4">
                      <div className="flex justify-between items-center mb-2">
                        <h3 className="text-sm font-medium text-gray-700">Data Preview</h3>
                        <Select
                          options={rowCountOptions}
                          value={rowCountOptions.find(opt => opt.value === previewRowCount)}
                          onChange={handleRowCountChange}
                          className="w-32"
                          classNamePrefix="select"
                          isSearchable={false}
                        />
                      </div>

                      <div className="overflow-x-auto border border-[var(--color-gray-200)] rounded-lg max-h-96">
                        <table className="min-w-full divide-y divide-[var(--color-gray-200)]">
                          <thead className="bg-[var(--color-gray-50)] sticky top-0">
                            <tr>
                              {columns.map((col) => (
                                <th key={col} className="px-4 py-3 text-left text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">
                                  {col}
                                  <span className="block text-xs font-normal text-[var(--color-gray-500)] mt-1">
                                    {columnTypes[col] === 'numeric' ? 'Numeric' :
                                     columnTypes[col] === 'categorical' ? 'Categorical' :
                                     columnTypes[col] === 'numeric-categorical' ? 'Numeric-Categorical' : ''}
                                  </span>
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-[var(--color-gray-200)]">
                            {isLoadingPreview ? (
                              <tr>
                                <td colSpan={columns.length} className="px-4 py-4 text-center text-sm text-gray-500">
                                  Loading preview data...
                                </td>
                              </tr>
                            ) : previewData.length > 0 ? (
                              previewData.map((row, i) => (
                                <tr key={i}>
                                  {columns.map((col) => (
                                    <td key={`${i}-${col}`} className="px-4 py-2 whitespace-nowrap text-sm text-[var(--color-gray-500)] max-w-xs truncate">
                                      {row[col]}
                                    </td>
                                  ))}
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan={columns.length} className="px-4 py-4 text-center text-sm text-gray-500">
                                  No data available
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {showVisualization === 'stats' && (
                    <div className="mb-4 bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)] overflow-x-auto">
                      <h4 className="text-sm font-medium text-[var(--color-gray-700)] mb-2">Dataset Statistics</h4>
                      {isLoadingStats ? (
                        <div className="text-center py-4 text-sm text-gray-500">Loading statistics...</div>
                      ) : datasetStats && Object.keys(datasetStats).length > 0 ? (
                        <>
                          <div className="grid grid-cols-2 gap-4 mb-2">
                            <div className="bg-white p-2 rounded border border-[var(--color-gray-200)]">
                              <p className="text-xs text-[var(--color-gray-500)]">Rows</p>
                              <p className="font-medium">{Number(Object.values(datasetStats)[0]?.[0] ?? 0).toLocaleString()}</p>
                            </div>
                            <div className="bg-white p-2 rounded border border-[var(--color-gray-200)]">
                              <p className="text-xs text-[var(--color-gray-500)]">Columns</p>
                              <p className="font-medium">{Object.keys(datasetStats).length}</p>
                            </div>
                          </div>

                          <table className="min-w-full divide-y divide-[var(--color-gray-200)]">
                            <thead className="bg-[var(--color-gray-100)]">
                              <tr>
                                <th className="px-4 py-2 text-left text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Statistic</th>
                                {Object.keys(datasetStats).map(col => (
                                  <th key={col} className="px-4 py-2 text-left text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-[var(--color-gray-200)]">
                              {[
                                { name: "Count", index: 0 },
                                { name: "Mean", index: 1 },
                                { name: "Std Dev", index: 2 },
                                { name: "Min", index: 3 },
                                { name: "25%", index: 4 },
                                { name: "Median", index: 5 },
                                { name: "75%", index: 6 },
                                { name: "Max", index: 7 }
                              ].map(({ name, index }) => (
                                <tr key={name}>
                                  <td className="px-4 py-2 whitespace-nowrap text-sm font-medium text-[var(--color-gray-700)]">{name}</td>
                                  {Object.entries(datasetStats).map(([col, values]) => (
                                    <td key={`${name}-${col}`} className="px-4 py-2 whitespace-nowrap text-sm text-[var(--color-gray-500)]">
                                      {values?.[index] !== undefined ? (
                                        typeof values[index] === 'number' ? (
                                          Number.isInteger(values[index]) ?
                                            values[index].toLocaleString() :
                                            values[index].toFixed(4)
                                        ) : values[index]
                                      ) : '-'}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </>
                      ) : (
                        <div className="text-center py-4 text-sm text-gray-500">
                          {datasetStats ? "No statistics available" : "Upload data to see statistics"}
                        </div>
                      )}
                    </div>
                  )}

                  {/* ---------------- Correlation Matrix Tab ---------------- */}
                  {showVisualization === 'correlation' && (
                    <div className="mb-4 bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)]">
                      <div className="flex justify-between items-center mb-3">
                        <h4 className="text-sm font-medium text-[var(--color-gray-700)]">Correlation Matrix</h4>
                        <span className="text-xs text-[var(--color-gray-500)]">
                          Green = positive, Red = negative, intensity ∝ |r|
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded border border-[var(--color-gray-200)]">
                        <CorrelationHeatmap matrix={correlationMatrix} />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ================================================================
              STEP 2 — Configure
             ================================================================ */}
          {columns.length > 0 && (
            <div className="bg-white rounded-xl shadow-md p-6 mb-8 border border-[var(--color-gray-200)]">
              <h2 className="text-xl font-semibold text-[var(--color-gray-900)] mb-4 flex items-center">
                <span className="bg-[var(--color-primary-100)] text-[var(--color-primary-800)] rounded-full w-6 h-6 flex items-center justify-center mr-2 text-sm">2</span>
                Configure Model
              </h2>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Features (Select multiple)</label>
                    <Select
                      isMulti
                      options={featureOptions}
                      value={featureOptions.filter(opt => formData.features.includes(opt.value))}
                      onChange={handleFeatureSelect}
                      className="basic-multi-select"
                      classNamePrefix="select"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Target Column</label>
                    <select
                      name="target_column"
                      value={formData.target_column}
                      onChange={handleTargetSelect}
                      className="mt-1 block w-full pl-3 pr-10 py-2 text-base border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] sm:text-sm rounded-md"
                      required
                    >
                      <option value="">Select target column</option>
                      {columns.map((col) => (
                        <option key={col} value={col}>
                          {col} ({columnTypes[col] === 'numeric' ? 'Numeric' :
                                 columnTypes[col] === 'categorical' ? 'Categorical' :
                                 columnTypes[col] === 'numeric-categorical' ? 'Numeric-Categorical' : ''})
                        </option>
                      ))}
                    </select>
                    {targetType && (
                      <p className="mt-1 text-xs text-[var(--color-gray-500)]">
                        Problem type: {targetType === 'both' ? 'Classification or Regression' : targetType}
                      </p>
                    )}
                  </div>
                </div>

                <div className="border-t border-[var(--color-gray-200)] my-4"></div>

                <h3 className="text-sm font-medium text-[var(--color-gray-700)] mb-2">Data Preprocessing</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Encoder</label>
                    <select
                      name="encoder"
                      value={formData.encoder}
                      onChange={handleChange}
                      className="mt-1 block w-full pl-3 pr-10 py-2 text-base border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] sm:text-sm rounded-md"
                    >
                      <option value="LabelEncoder">Label Encoder</option>
                      <option value="OneHotEncoder">One Hot Encoder</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Scaler</label>
                    <select
                      name="scaler"
                      value={formData.scaler}
                      onChange={handleChange}
                      className="mt-1 block w-full pl-3 pr-10 py-2 text-base border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] sm:text-sm rounded-md"
                    >
                      <option value="StandardScaler">Standard Scaler</option>
                      <option value="MinMaxScaler">MinMax Scaler</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Missing Value Fill</label>
                    <select
                      name="missing_value_strategy"
                      value={formData.missing_value_strategy}
                      onChange={handleChange}
                      className="mt-1 block w-full pl-3 pr-10 py-2 text-base border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] sm:text-sm rounded-md"
                    >
                      <option value="mean">Mean (numeric)</option>
                      <option value="median">Median (numeric)</option>
                    </select>
                    <p className="mt-1 text-xs text-[var(--color-gray-500)]">Categorical columns use mode.</p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Test Size</label>
                    <div className="flex items-center">
                      <input
                        type="range"
                        name="test_size"
                        min="0.1"
                        max="0.5"
                        step="0.05"
                        value={formData.test_size}
                        onChange={handleChange}
                        className="w-full h-2 bg-[var(--color-gray-200)] rounded-lg appearance-none cursor-pointer"
                      />
                      <span className="ml-3 text-sm text-[var(--color-gray-700)] w-10">{formData.test_size}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Random State</label>
                    <input
                      type="number"
                      name="random_state"
                      value={formData.random_state}
                      onChange={handleChange}
                      className="block w-full pl-3 pr-3 py-2 border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] sm:text-sm rounded-md"
                    />
                  </div>

                  {(targetType === 'classification' || targetType === 'both') && (
                    <div className="flex items-end">
                      <div className="flex items-center h-10">
                        <input
                          id="stratify"
                          name="stratify"
                          type="checkbox"
                          checked={formData.stratify}
                          onChange={handleChange}
                          className="h-4 w-4 text-[var(--color-primary-600)] focus:ring-[var(--color-primary-500)] border-[var(--color-gray-300)] rounded"
                        />
                        <label htmlFor="stratify" className="ml-2 block text-sm text-[var(--color-gray-700)]">
                          Stratify Split (for classification)
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                <div className="border-t border-[var(--color-gray-200)] my-4"></div>

                {formData.target_column && (
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">Model Type</label>
                    <select
                      name="model_type"
                      value={formData.model_type}
                      onChange={handleChange}
                      className="mt-1 block w-full pl-3 pr-10 py-2 text-base border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] sm:text-sm rounded-md"
                      required
                    >
                      <option value="">Select a model</option>
                      {getModelOptions().map(option => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </div>
                )}

                {formData.model_type && (
                  <div className="bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)]">
                    <h3 className="text-sm font-medium text-[var(--color-gray-700)] mb-3">Model Parameters</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {Object.entries(getCurrentModelParameters()).map(([param, config]) => (
                        <div key={param}>
                          <label className="block text-xs font-medium text-[var(--color-gray-600)] mb-1 capitalize">
                            {param.replace(/_/g, ' ')}
                          </label>
                          {config.type === 'number' ? (
                            <input
                              type="number"
                              value={formData.parameters[param] ?? config.value}
                              onChange={(e) => handleParameterChange(param, e.target.value)}
                              onBlur={() => handleBlur(param)}
                              min={config.min}
                              max={config.max}
                              step={config.step || 1}
                              placeholder={config.placeholder || String(config.value)}
                              className="block w-full pl-3 pr-3 py-2 text-sm border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] rounded-md"
                            />
                          ) : config.type === 'select' ? (
                            <select
                              value={formData.parameters[param] ?? config.value}
                              onChange={(e) => handleParameterChange(param, e.target.value)}
                              onBlur={() => handleBlur(param)}
                              className="block w-full pl-3 pr-10 py-2 text-sm border border-[var(--color-gray-300)] focus:outline-none focus:ring-[var(--color-primary-500)] focus:border-[var(--color-primary-500)] rounded-md"
                            >
                              {config.options.map(option => (
                                <option key={option} value={option}>{option}</option>
                              ))}
                            </select>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={isLoading || !formData.target_column || formData.features.length === 0 || !formData.model_type}
                    className={`w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-gradient-to-r from-[var(--color-primary-600)] to-[var(--color-accent-500)] hover:from-[var(--color-primary-700)] hover:cursor-pointer hover:to-[var(--color-accent-600)] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[var(--color-primary-500)] transition ${
                      isLoading || !formData.target_column || formData.features.length === 0 || !formData.model_type ? 'opacity-50 cursor-not-allowed' : ''
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Training Model...
                      </>
                    ) : 'Train Model'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ================================================================
              STEP 3 — Results
             ================================================================ */}
          {results && (
            <div className="bg-white rounded-xl shadow-md p-6 border border-[var(--color-gray-200)]">
              <h2 className="text-xl font-semibold text-[var(--color-gray-900)] mb-4 flex items-center">
                <span className="bg-[var(--color-primary-100)] text-[var(--color-primary-800)] rounded-full w-6 h-6 flex items-center justify-center mr-2 text-sm">3</span>
                Results
              </h2>

              {error && (
                <div className="bg-red-50 border-l-4 border-red-400 p-4 mb-6 rounded">
                  <div className="flex">
                    <div className="flex-shrink-0">
                      <svg className="h-5 w-5 text-red-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div className="ml-3">
                      <p className="text-sm text-red-700">{error}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Headline score */}
              <div className="w-full m-2">
                <div className="bg-gradient-to-r from-[var(--color-primary-50)] to-[var(--color-primary-100)] p-4 rounded-lg border border-[var(--color-primary-200)]">
                  <h3 className="text-sm font-medium text-[var(--color-primary-800)] mb-2">
                    {accuracyScore.isRegression ? 'R² Score' : 'Accuracy Score'}
                  </h3>
                  <p className="text-3xl font-bold text-[var(--color-primary-600)]">
                    {accuracyScore.isRegression ?
                      accuracyScore.accuracy.toFixed(4) :
                      (accuracyScore.accuracy * 100).toFixed(2) + '%'}
                  </p>
                </div>
              </div>

              {/* ---------------- Train/Test Split Visualization ---------------- */}
              {splitInfo && (
                <div className="mb-6">
                  <h3 className="text-sm font-medium text-[var(--color-gray-700)] mb-2">Train/Test Split</h3>
                  <SplitVisualization splitInfo={splitInfo} />
                </div>
              )}

              {/* ---------------- Full Metrics Grid ---------------- */}
              <div className="mb-6">
                <h3 className="text-sm font-medium text-[var(--color-gray-700)] mb-2">Additional Metrics</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {accuracyScore.isRegression ? (
                    <>
                      <MetricCard label="Mean Squared Error" value={accuracyScore.mse} />
                      <MetricCard label="Mean Absolute Error" value={accuracyScore.mae} />
                      <MetricCard label="Root Mean Squared Error" value={accuracyScore.rmse} />
                    </>
                  ) : (
                    <>
                      <MetricCard label="Precision (weighted)" value={accuracyScore.precision} />
                      <MetricCard label="Recall (weighted)" value={accuracyScore.recall} />
                      <MetricCard label="F1 Score (weighted)" value={accuracyScore.f1} />
                    </>
                  )}
                </div>
              </div>

              {/* ---------------- Feature Importance ---------------- */}
              {featureImportance ? (
                <div className="mb-6">
                  <h3 className="text-sm font-medium text-[var(--color-gray-700)] mb-2">Feature Importance</h3>
                  <div className="bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)]">
                    <Bar
                      data={{
                        labels: featureImportance.labels,
                        datasets: [{
                          label: 'Feature Importance',
                          data: featureImportance.values,
                          backgroundColor: 'rgba(79, 70, 229, 0.7)',
                          borderColor: 'rgba(79, 70, 229, 1)',
                          borderWidth: 1
                        }]
                      }}
                      options={{
                        indexAxis: 'y',
                        responsive: true,
                        plugins: {
                          legend: { display: false },
                          tooltip: { callbacks: { label: (context) => context.parsed.x.toFixed(4) } }
                        },
                        scales: { x: { beginAtZero: true } }
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="mb-6 bg-yellow-50 border-l-4 border-yellow-400 p-4 rounded">
                  <div className="flex">
                    <div className="flex-shrink-0">
                      <ExclamationTriangleIcon className="h-5 w-5 text-yellow-400" />
                    </div>
                    <div className="ml-3">
                      <p className="text-sm text-yellow-700">Feature importance not available for this model type.</p>
                    </div>
                  </div>
                </div>
              )}
                            {/* ---------------- ROC Curve (Binary Classification) ---------------- */}
              {rocCurve && (
                <div className="mb-6">
                  <div className="flex justify-between items-center mb-2">
                    <h3 className="text-sm font-medium text-[var(--color-gray-700)]">
                      ROC Curve
                    </h3>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-[var(--color-primary-100)] text-[var(--color-primary-800)]">
                      AUC = {rocCurve.auc.toFixed(4)}
                    </span>
                  </div>
                  <div className="bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)]">
                    <div className="h-96">
                      <Line
                        data={{
                          labels: rocCurve.fpr.map(f => f.toFixed(4)),
                          datasets: [
                            {
                              label: `ROC (AUC = ${rocCurve.auc.toFixed(4)})`,
                              data: rocCurve.tpr,
                              borderColor: 'rgba(79, 70, 229, 1)',        // primary-600
                              backgroundColor: 'rgba(79, 70, 229, 0.15)',
                              borderWidth: 2,
                              fill: true,
                              tension: 0,
                              pointRadius: 0,
                            },
                            {
                              label: 'Random Classifier (AUC = 0.5000)',
                              data: rocCurve.fpr,                        // y = x
                              borderColor: 'rgba(220, 38, 38, 0.7)',     // red-600
                              backgroundColor: 'rgba(0,0,0,0)',
                              borderWidth: 1.5,
                              borderDash: [6, 4],
                              fill: false,
                              tension: 0,
                              pointRadius: 0,
                            },
                          ],
                        }}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: {
                            legend: { position: 'top' },
                            tooltip: {
                              callbacks: {
                                label: (ctx) =>
                                  `${ctx.dataset.label}: FPR=${parseFloat(ctx.label).toFixed(4)}, TPR=${ctx.parsed.y.toFixed(4)}`,
                              },
                            },
                          },
                          scales: {
                            x: {
                              title: { display: true, text: 'False Positive Rate' },
                              beginAtZero: true,
                              max: 1,
                              ticks: { stepSize: 0.2 },
                            },
                            y: {
                              title: { display: true, text: 'True Positive Rate' },
                              beginAtZero: true,
                              max: 1,
                              ticks: { stepSize: 0.2 },
                            },
                          },
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-[var(--color-gray-500)]">
                      The blue curve shows the model's tradeoff between true and false positives.
                      The closer it hugs the top-left corner, the better. AUC of 0.5 (red dashed line)
                      is random guessing.
                    </p>
                  </div>
                </div>
              )}
              {/* ---------------- Confusion Matrix Heatmap ---------------- */}
              {confusionMatrix && (
                <div className="mb-6">
                  <h3 className="text-sm font-medium text-[var(--color-gray-700)] mb-2">Confusion Matrix</h3>
                  <div className="bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)]">
                    <ConfusionMatrix
                      matrix={confusionMatrix.matrix}
                      labels={confusionMatrix.labels}
                    />
                    <p className="mt-2 text-xs text-[var(--color-gray-500)]">
                      Diagonal cells (green) = correct predictions. Off-diagonal (red) = misclassifications.
                    </p>
                  </div>
                </div>
              )}
              {/* ---------------- Actual vs Predicted (Regression) ---------------- */}
              {predictionsVsActual && predictionsVsActual.length > 0 && (
                <div className="mb-6">
                  <h3 className="text-sm font-medium text-[var(--color-gray-700)] mb-2">
                    Actual vs Predicted
                  </h3>
                  <div className="bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)]">
                    <div className="h-96">
                      <Scatter
                        data={{
                          datasets: [
                            {
                              // Reference line y = x, drawn from the observed range
                              label: 'Perfect Prediction',
                              data: (() => {
                                const actuals = predictionsVsActual.map(p => p.actual);
                                const minVal = Math.min(...actuals);
                                const maxVal = Math.max(...actuals);
                                return [
                                  { x: minVal, y: minVal },
                                  { x: maxVal, y: maxVal },
                                ];
                              })(),
                              borderColor: 'rgba(220, 38, 38, 0.9)',   // red-600
                              backgroundColor: 'rgba(220, 38, 38, 0.9)',
                              borderWidth: 2,
                              pointRadius: 0,
                              showLine: true,
                              fill: false,
                              tension: 0,
                            },
                            {
                              label: 'Model Predictions',
                              data: predictionsVsActual.map(p => ({
                                x: p.actual,
                                y: p.predicted,
                              })),
                              backgroundColor: 'rgba(79, 70, 229, 0.6)',   // primary-600
                              borderColor: 'rgba(79, 70, 229, 1)',
                              pointRadius: 4,
                            },
                          ],
                        }}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: {
                            legend: { position: 'top' },
                            tooltip: {
                              callbacks: {
                                label: (ctx) =>
                                  `${ctx.dataset.label}: (actual=${ctx.parsed.x.toFixed(4)}, predicted=${ctx.parsed.y.toFixed(4)})`,
                              },
                            },
                          },
                          scales: {
                            x: {
                              title: { display: true, text: 'Actual' },
                              beginAtZero: false,
                            },
                            y: {
                              title: { display: true, text: 'Predicted' },
                              beginAtZero: false,
                            },
                          },
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-[var(--color-gray-500)]">
                      Points near the red diagonal line indicate accurate predictions.
                      Systematic deviation reveals where the model struggles.
                    </p>
                  </div>
                </div>
              )}
              {/* ---------------- Classification Report Table ---------------- */}
              {classificationReport && (
                <div className="mb-6">
                  <h3 className="text-sm font-medium text-[var(--color-gray-700)] mb-2">Classification Report</h3>
                  <div className="bg-[var(--color-gray-50)] p-4 rounded-lg border border-[var(--color-gray-200)] overflow-x-auto">
                    <table className="min-w-full divide-y divide-[var(--color-gray-200)] text-sm">
                      <thead className="bg-[var(--color-gray-100)]">
                        <tr>
                          <th className="px-4 py-2 text-left text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Class</th>
                          <th className="px-4 py-2 text-right text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Precision</th>
                          <th className="px-4 py-2 text-right text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Recall</th>
                          <th className="px-4 py-2 text-right text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">F1-Score</th>
                          <th className="px-4 py-2 text-right text-xs font-medium text-[var(--color-gray-700)] uppercase tracking-wider">Support</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-[var(--color-gray-200)]">
                        {Object.entries(classificationReport).map(([key, value]) => {
                          // Skip summary rows — they're rendered separately below.
                          if (['accuracy', 'macro avg', 'weighted avg'].includes(key)) return null;
                          return (
                            <tr key={key}>
                              <td className="px-4 py-2 font-medium text-[var(--color-gray-700)]">{key}</td>
                              <td className="px-4 py-2 text-right text-[var(--color-gray-600)]">
                                {typeof value.precision === 'number' ? value.precision.toFixed(4) : '—'}
                              </td>
                              <td className="px-4 py-2 text-right text-[var(--color-gray-600)]">
                                {typeof value.recall === 'number' ? value.recall.toFixed(4) : '—'}
                              </td>
                              <td className="px-4 py-2 text-right text-[var(--color-gray-600)]">
                                {typeof value['f1-score'] === 'number' ? value['f1-score'].toFixed(4) : '—'}
                              </td>
                              <td className="px-4 py-2 text-right text-[var(--color-gray-600)]">
                                {value.support ?? '—'}
                              </td>
                            </tr>
                          );
                        })}

                        {/* Summary rows */}
                        {classificationReport['macro avg'] && (
                          <tr className="bg-[var(--color-gray-50)] font-medium">
                            <td className="px-4 py-2 text-[var(--color-gray-700)]">Macro Avg</td>
                            <td className="px-4 py-2 text-right">{classificationReport['macro avg'].precision.toFixed(4)}</td>
                            <td className="px-4 py-2 text-right">{classificationReport['macro avg'].recall.toFixed(4)}</td>
                            <td className="px-4 py-2 text-right">{classificationReport['macro avg']['f1-score'].toFixed(4)}</td>
                            <td className="px-4 py-2 text-right">{classificationReport['macro avg'].support}</td>
                          </tr>
                        )}
                        {classificationReport['weighted avg'] && (
                          <tr className="bg-[var(--color-gray-100)] font-semibold">
                            <td className="px-4 py-2 text-[var(--color-gray-800)]">Weighted Avg</td>
                            <td className="px-4 py-2 text-right">{classificationReport['weighted avg'].precision.toFixed(4)}</td>
                            <td className="px-4 py-2 text-right">{classificationReport['weighted avg'].recall.toFixed(4)}</td>
                            <td className="px-4 py-2 text-right">{classificationReport['weighted avg']['f1-score'].toFixed(4)}</td>
                            <td className="px-4 py-2 text-right">{classificationReport['weighted avg'].support}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  onClick={handleSaveModel}
                  className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-[var(--color-accent-600)] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[var(--color-accent-500)] transition backdrop-blur-sm hover:backdrop-blur-md cursor-pointer"
                >
                  Save Model
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Playground;