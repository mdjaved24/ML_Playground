from django.urls import path
from backend_app.ml.views import (
    UploadFileView,
    ModelTrainigView,
    SaveModelView,
    SavedModelDetailView,
    PredictionView,
    DatasetPreviewAPI,
    ModelDownloadView,
    DashboardStats,
    ExportScriptView,
    ExportNotebookView,
)

urlpatterns = [
    path('upload/', UploadFileView.as_view(), name='upload-file'),
    path('dataset-preview/', DatasetPreviewAPI.as_view(), name='dataset-preview'),
    path('train/', ModelTrainigView.as_view(), name='train-model'),
    path('save/', SaveModelView.as_view(), name='save-model'),
    path('saved-model/<int:pk>/', SavedModelDetailView.as_view(), name='save-model-detail'),
    path('download-model/<int:pk>/', ModelDownloadView.as_view(), name='download-model'),
    path('export-script/<int:pk>/', ExportScriptView.as_view(), name='export-script'),
    path('export-notebook/<int:pk>/', ExportNotebookView.as_view(), name='export-notebook'), 
    path('predict/<int:pk>/', PredictionView.as_view(), name='predict'),
    path('dashboard-stats/', DashboardStats.as_view(), name='dashboard-stats'),
]