import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import {
  FiActivity,
  FiDatabase,
  FiTrendingUp,
  FiClock,
  FiArrowRight
} from 'react-icons/fi';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';
import axios from 'axios';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Format an accuracy value (0..1 fraction for classification, raw R² for
 * regression) into a human-readable string.
 */
const formatAccuracy = (accuracy, problemType) => {
  if (accuracy === null || accuracy === undefined || isNaN(accuracy)) {
    return '—';
  }
  const num = parseFloat(accuracy);
  if (problemType === 'classification') {
    return `${(num * 100).toFixed(1)}%`;
  }
  return num.toFixed(4); // R²
};

/**
 * Returns a human-readable label suffix for the accuracy display.
 */
const accuracyLabel = (problemType) =>
  problemType === 'classification' ? 'accuracy' : 'R² score';

/**
 * Semantic colors per performance bucket. Falls back to a neutral color
 * if the backend adds a bucket we don't recognize.
 */
const PERFORMANCE_COLORS = {
  'High (>90%)': '#10B981',     // green-500
  'Good (80-90%)': '#3B82F6',   // blue-500
  'Fair (70-80%)': '#F59E0B',   // amber-500
  'Poor (<70%)': '#EF4444',     // red-500
};

const FALLBACK_COLORS = ['#8B5CF6', '#EC4899', '#06B6D4', '#84CC16'];

const getPerformanceColor = (name, index) =>
  PERFORMANCE_COLORS[name] || FALLBACK_COLORS[index % FALLBACK_COLORS.length];

/**
 * Relative time — "just now", "5m ago", "3h ago", "2d ago", or a date.
 */
const relativeTime = (isoString) => {
  if (!isoString) return '—';
  const then = new Date(isoString).getTime();
  const now = Date.now();
  const diff = Math.max(0, now - then);

  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;

  const d = new Date(isoString);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function Dashboard() {
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [performanceData, setPerformanceData] = useState([]);

  const API_URL = import.meta.env.VITE_API_URL;
  const accessToken = localStorage.getItem('access');

  // -------------------------------------------------------------------------
  // Fetch
  // -------------------------------------------------------------------------
  useEffect(() => {
    document.title = 'Dashboard';

    const fetchDashboardData = async () => {
      try {
        const response = await axios.get(`${API_URL}/file/dashboard-stats/`, {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
          },
        });

        const data = response.data;
        setDashboardData(data);

        // Normalize performance distribution into recharts-friendly shape.
        // Backend returns: [{ performance_range: 'Good (80-90%)', count: N, avg_accuracy: ... }]
        const perf = Array.isArray(data?.performance_distribution)
          ? data.performance_distribution.map((item, idx) => ({
              name: item.performance_range,
              value: item.count,
              avgAccuracy: item.avg_accuracy,
              color: getPerformanceColor(item.performance_range, idx),
            }))
          : [];
        setPerformanceData(perf);

        setError(null);
      } catch (err) {
        console.error('Failed to fetch dashboard data:', err);
        setError('Failed to load dashboard data');
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  // -------------------------------------------------------------------------
  // Derived metrics
  // -------------------------------------------------------------------------
  const metrics = useMemo(() => {
    if (!dashboardData) return [];

    const recent = dashboardData.recent_activity || [];
    const totalCount = dashboardData.total_models || 0;

    const avgAccuracy = parseFloat(dashboardData.avg_accuracy ?? 0);
    const avgTrainingTime = parseFloat(dashboardData.avg_training_time ?? 0);

    const activeModels = dashboardData.active_models ?? 0;
    const recentCount = recent.length;
    const activePercent = totalCount ? (activeModels / totalCount) * 100 : 0;

    return [
      {
        title: 'Trained Models',
        value: totalCount,
        icon: <FiDatabase className="text-2xl text-purple-500" />,
        description: 'Total models trained',
        trend: recentCount ? `${recentCount} recent` : '',
      },
      {
        title: 'Avg Accuracy',
        value: isNaN(avgAccuracy) ? '–' : `${avgAccuracy.toFixed(1)}%`,
        icon: <FiTrendingUp className="text-2xl text-green-500" />,
        description: 'Across all models',
        trend: '',
      },
      {
        title: 'Active Models',
        value: activeModels,
        icon: <FiActivity className="text-2xl text-blue-500" />,
        description: 'Currently active',
        trend: totalCount ? `${activePercent.toFixed(0)}% of total` : '',
      },
      {
        title: 'Avg Training Time',
        value: isNaN(avgTrainingTime) ? '–' : `${avgTrainingTime.toFixed(2)}s`,
        icon: <FiClock className="text-2xl text-orange-500" />,
        description: 'Per model',
        trend: '',
      },
    ];
  }, [dashboardData]);

  // -------------------------------------------------------------------------
  // Derived distribution data
  // -------------------------------------------------------------------------
  const modelDistribution = useMemo(() => {
    if (!dashboardData) {
      return { classification: 0, regression: 0, total: 0 };
    }
    const types = dashboardData.model_types || {};
    const classification = types.classification || 0;
    const regression = types.regression || 0;
    return {
      classification,
      regression,
      total: dashboardData.total_models || classification + regression,
    };
  }, [dashboardData]);

  // -------------------------------------------------------------------------
  // Derived recent activity
  // -------------------------------------------------------------------------
  const recentActivity = useMemo(() => {
    if (!dashboardData) return [];
    return (dashboardData.recent_activity || []).map((model) => ({
      model: model.name,
      type: (model.config__problem_type || '').toLowerCase(), // ← normalize case
      accuracy: model.accuracy,
      created_at: model.created_at,
      time: relativeTime(model.created_at),
    }));
  }, [dashboardData]);

  // -------------------------------------------------------------------------
  // Loading state
  // -------------------------------------------------------------------------
  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-gray-50">
        <Navbar />
        <div className="flex-grow flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
        </div>
        <Footer />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Error state
  // -------------------------------------------------------------------------
  if (error || !dashboardData) {
    return (
      <div className="min-h-screen flex flex-col bg-gray-50">
        <Navbar />
        <div className="flex-grow flex items-center justify-center">
          <div className="text-center p-6 bg-red-50 rounded-lg">
            <p className="text-red-600">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 bg-purple-600 text-white rounded hover:bg-purple-700"
            >
              Retry
            </button>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Empty state — user has no models yet
  // -------------------------------------------------------------------------
  const hasNoModels = modelDistribution.total === 0;

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Navbar />

      {/* Header */}
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex justify-between items-center flex-wrap gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                Model Training Dashboard
              </h1>
              <p className="text-sm text-gray-500 mt-1">
                Monitor your machine learning model performance
              </p>
            </div>
            <Link
              to="/playground"
              className="btn-primary px-4 py-2 rounded-md bg-purple-600 text-white hover:bg-purple-700 transition flex items-center"
            >
              <svg
                className="w-5 h-5 mr-2"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 6v6m0 0v6m0-6h6m-6 0H6"
                />
              </svg>
              Train New Model
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-grow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {/* Key metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {metrics.map((metric, index) => (
              <div
                key={index}
                className="bg-white p-5 rounded-lg shadow-sm border border-gray-200 hover:shadow-md transition"
              >
                <div className="flex justify-between">
                  <div>
                    <p className="text-sm text-gray-500 uppercase tracking-wider">
                      {metric.title}
                    </p>
                    <p className="text-2xl font-semibold mt-1">{metric.value}</p>
                  </div>
                  <div className="p-2 bg-gray-100 rounded-full">{metric.icon}</div>
                </div>
                <p className="text-xs text-gray-500 mt-3">
                  {metric.description}
                  {metric.trend && (
                    <>
                      {' • '}
                      <span className="text-purple-600">{metric.trend}</span>
                    </>
                  )}
                </p>
              </div>
            ))}
          </div>

          {/* Main content */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            {/* Performance distribution */}
            <div className="bg-white rounded-lg shadow-sm overflow-hidden border border-gray-200 lg:col-span-2">
              <div className="px-6 py-4 border-b border-gray-200">
                <h2 className="font-semibold text-lg text-gray-900">
                  Model Performance Distribution
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  Breakdown of models by accuracy ranges
                </p>
              </div>
              <div className="p-6 h-80">
                {performanceData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-gray-500">
                    No models yet — train your first model to see the distribution.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={performanceData}
                        cx="50%"
                        cy="50%"
                        labelLine={false}
                        outerRadius={90}
                        innerRadius={45}
                        dataKey="value"
                        nameKey="name"
                        label={({ name, percent }) =>
                          percent > 0.05
                            ? `${(percent * 100).toFixed(0)}%`
                            : ''
                        }
                        labelStyle={{ fontSize: 12, fill: '#fff', fontWeight: 600 }}
                      >
                        {performanceData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value, name, props) => [
                          `${value} model${value === 1 ? '' : 's'}`,
                          name,
                        ]}
                      />
                      <Legend
                        verticalAlign="bottom"
                        height={36}
                        formatter={(value, entry) => {
                          const item = performanceData.find(
                            (p) => p.name === value
                          );
                          const total = performanceData.reduce(
                            (sum, p) => sum + p.value,
                            0
                          );
                          const pct = total
                            ? ((item?.value || 0) / total) * 100
                            : 0;
                          return `${value} — ${item?.value ?? 0} (${pct.toFixed(0)}%)`;
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Model types */}
            <div className="bg-white rounded-lg shadow-sm overflow-hidden border border-gray-200">
              <div className="px-6 py-4 border-b border-gray-200">
                <h2 className="font-semibold text-lg text-gray-900">Model Types</h2>
                <p className="text-sm text-gray-500 mt-1">
                  Distribution of your trained models
                </p>
              </div>
              <div className="p-6">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <span className="text-3xl font-bold">
                      {modelDistribution.total}
                    </span>
                    <span className="text-gray-500 ml-1">total models</span>
                  </div>
                </div>

                <div className="space-y-4">
                  {/* Classification */}
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium">Classification</span>
                      <span>
                        {modelDistribution.total
                          ? Math.round(
                              (modelDistribution.classification /
                                modelDistribution.total) *
                                100
                            )
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2.5">
                      <div
                        className="bg-blue-600 h-2.5 rounded-full"
                        style={{
                          width: `${
                            modelDistribution.total
                              ? (modelDistribution.classification /
                                  modelDistribution.total) *
                                100
                              : 0
                          }%`,
                        }}
                      ></div>
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      {modelDistribution.classification} models
                    </div>
                  </div>

                  {/* Regression */}
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium">Regression</span>
                      <span>
                        {modelDistribution.total
                          ? Math.round(
                              (modelDistribution.regression /
                                modelDistribution.total) *
                                100
                            )
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2.5">
                      <div
                        className="bg-green-600 h-2.5 rounded-full"
                        style={{
                          width: `${
                            modelDistribution.total
                              ? (modelDistribution.regression /
                                  modelDistribution.total) *
                                100
                              : 0
                          }%`,
                        }}
                      ></div>
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      {modelDistribution.regression} models
                    </div>
                  </div>
                </div>

                {/* Comparison note — only render if both counts > 0 */}
                {modelDistribution.classification > 0 &&
                  modelDistribution.regression > 0 && (
                    <div className="mt-6 bg-gray-50 p-3 rounded">
                      <p className="text-sm font-medium text-gray-700">
                        {modelDistribution.classification >
                        modelDistribution.regression ? (
                          <>
                            <span className="text-blue-600">Classification</span>{' '}
                            models are{' '}
                            {(
                              modelDistribution.classification /
                              modelDistribution.regression
                            ).toFixed(1)}
                            x more common
                          </>
                        ) : (
                          <>
                            <span className="text-green-600">Regression</span>{' '}
                            models are{' '}
                            {(
                              modelDistribution.regression /
                              modelDistribution.classification
                            ).toFixed(1)}
                            x more common
                          </>
                        )}
                      </p>
                    </div>
                  )}
              </div>
            </div>
          </div>

          {/* Recent activity */}
          <div className="bg-white rounded-lg shadow-sm overflow-hidden border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-lg text-gray-900">
                  Recent Training Activity
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  Your most recent model training sessions
                </p>
              </div>
              <Link
                to="/models"
                className="text-sm text-purple-600 hover:text-purple-700 flex items-center gap-1 whitespace-nowrap"
              >
                View all <FiArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="divide-y divide-gray-200">
              {recentActivity.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-500">
                  No recent activity yet.
                </div>
              ) : (
                recentActivity.map((activity, index) => {
                  const isClassification = activity.type === 'classification';
                  return (
                    <div
                      key={index}
                      className="p-4 hover:bg-gray-50 transition"
                    >
                      <div className="flex justify-between items-center flex-wrap gap-2">
                        <div className="flex items-center min-w-0">
                          <div className="p-2 rounded-full bg-green-100 text-green-600 flex-shrink-0">
                            <svg
                              className="w-5 h-5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M5 13l4 4L19 7"
                              />
                            </svg>
                          </div>
                          <div className="ml-4 min-w-0">
                            <h3 className="font-medium text-gray-900 truncate">
                              {activity.model}
                            </h3>
                            <div className="flex mt-1 space-x-3 flex-wrap items-center">
                              <span
                                className={`text-xs px-2 py-0.5 rounded-full capitalize ${
                                  isClassification
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-green-100 text-green-800'
                                }`}
                              >
                                {activity.type || 'unknown'}
                              </span>
                              <span className="text-xs text-gray-500">
                                {accuracyLabel(activity.type)}:{' '}
                                <span className="font-medium text-gray-700">
                                  {formatAccuracy(activity.accuracy, activity.type)}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                        <div
                          className="text-xs text-gray-500 whitespace-nowrap"
                          title={new Date(activity.created_at).toLocaleString()}
                        >
                          {activity.time}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default Dashboard;