"""
Django REST API for a machine learning model training and prediction system.

This module provides endpoints for:
- Uploading and previewing datasets
- Training machine learning models
- Saving and managing trained models
- Making predictions with saved models
- Downloading models
- Dashboard statistics
"""

from rest_framework import status
from rest_framework.views import APIView
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.core.files.storage import default_storage
from django.core.cache import cache
from django.http import HttpResponse
from django.conf import settings
from django.core.files.base import ContentFile
import uuid
from django.db.models import F, Avg, Count, Case, FloatField, When, Value, CharField
from sklearn import logger
from django.core.files.base import ContentFile
import io

from backend_app.models import UploadedDataset, ModelConfig, SavedModel
from backend_app.ml.serializers import (
    UploadFileSerializer, 
    ModelConfigSerializer, 
    SaveModelSerializer, 
    PredictionSerializer, 
    DatasetPreviewSerializer
)
from backend_app.ml.utils import read_file, preprocess_and_train, load_model_and_predict
from backend_app.ml.permissions import IsCreatedUser
from backend_app.ml.script_generator import build_script

import pandas as pd
import joblib
import os
import json
import hashlib
import zipfile
import io
from django.utils.text import slugify
from urllib.parse import quote


class UploadFileView(APIView):
    """
    API endpoint for uploading dataset files.
    
    Handles POST requests to upload files and associate them with the authenticated user.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        """
        Handle file upload.
        
        Args:
            request: Django request object containing the file and user info
            
        Returns:
            Response: Serialized file data or validation errors
        """
        request.data['user'] = request.user.id
        serializer = UploadFileSerializer(data=request.data)

        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_200_OK)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class DatasetPreviewAPI(APIView):
    permission_classes=[IsAuthenticated]
    """
    API endpoint for previewing dataset contents before processing.
    
    Provides statistics, column information, and sample data.
    """
    def post(self, request):
        """
        Generate preview of dataset including statistics and sample data.
        
        Args:
            request: Django request object containing the dataset file
            
        Returns:
            Response: Dataset preview data or error message
        """
        serializer = DatasetPreviewSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        dataset_obj = request.FILES.get('dataset')
        rows_count = int(request.data.get('row_count', 5))  # Default to 5 rows

        if not dataset_obj:
            return Response({"error": "No file uploaded."}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            # Read file based on extension
            if dataset_obj.name.endswith('.csv'):
                df = pd.read_csv(dataset_obj)
            elif dataset_obj.name.endswith(('.xls', '.xlsx')):
                df = pd.read_excel(dataset_obj)
            else:
                return Response(
                    {"error": "Unsupported file format. Only CSV and Excel files are supported"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Limit preview rows to actual dataset size
            if rows_count > df.shape[0]:
                rows_count = df.shape[0]
                
            # Prepare preview data
            preview_data = df.head(rows_count).fillna('').to_dict(orient='records')
            columns = list(df.columns)
            
            # Generate statistics
            try:
                desc = df.describe()
                stats = {
                    col: [
                        desc.loc['count', col],
                        desc.loc['mean', col],
                        desc.loc['std', col],
                        desc.loc['min', col],
                        desc.loc['25%', col],
                        desc.loc['50%', col],
                        desc.loc['75%', col],
                        desc.loc['max', col],
                    ]
                    for col in desc.columns
                }
            except Exception as e:
                stats = {"error": f"Could not generate stats: {str(e)}"}

            # Generate correlations
            try:
                correlation = df.corr(numeric_only=True).fillna('').to_dict()
            except Exception as e:
                correlation = {"error": f"Could not generate correlation: {str(e)}"}
            
            # Detect column types
            column_types = {}
            for col in columns:
                unique_values = df[col].dropna().unique()
                
                if pd.api.types.is_numeric_dtype(df[col]):
                    # Treat binary numeric columns as categorical
                    column_types[col] = 'categorical' if len(unique_values) <= 5 else 'numeric'
                else:
                    column_types[col] = 'categorical'

            return Response({
                "data": preview_data,
                "columns": columns,
                "column_types": column_types,
                "stats": stats,
                "correlation": correlation
            }, status=status.HTTP_200_OK)

        except Exception as e:
            return Response(
                {"error": f"Error processing file: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class ModelTrainigView(APIView):
    """
    API endpoint for training machine learning models.
    
    Handles the complete model training pipeline including validation, preprocessing,
    training, and caching of trained models.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        """
        Train a machine learning model with the provided dataset and configuration.
        
        Args:
            request: Django request object containing dataset and training config
            
        Returns:
            Response: Training results including model cache keys or error message
        """
        try:
            # 1. Validate file exists
            if 'dataset' not in request.FILES:
                return Response({"error": "No file uploaded"}, status=400)

            dataset = request.FILES['dataset']
            name = request.data.get('name')

            lst = name.split()
            lst1 = []
            for i in lst:
                i = i.capitalize()
                lst1.append(i)
                
            name = ' '.join(lst1)

            # 2. Validate config exists and is valid JSON
            if 'config' not in request.data:
                return Response({"error": "No config provided"}, status=400)

            try:
                config = json.loads(request.data.get('config'))
            except json.JSONDecodeError as e:
                return Response({"error": f"Invalid JSON config: {str(e)}"}, status=400)

            # 3. Validate required config fields
            required_fields = ['features', 'target_column', 'model_type']
            missing_fields = [field for field in required_fields if field not in config]
            if missing_fields:
                return Response({
                    "error": "Missing required fields in config",
                    "missing_fields": missing_fields
                }, status=400)

            # 4. Compute hash and check if file already exists
            dataset_hash = calculate_dataset_hash(dataset=dataset)

            file_instance, created = UploadedDataset.objects.get_or_create(
                dataset_hash=dataset_hash,
                defaults={
                    'name': name,
                    'user': request.user
                }
            )

            if created:
                # Save file content to variable first
                file_content = dataset.read()
                # Create new ContentFile from the content
                file_instance.dataset.save(
                    dataset.name,
                    ContentFile(file_content)
                )
                file_instance.save()
                # Reset original file for reading
                dataset.file = io.BytesIO(file_content)

            # 5. Prepare data for config serializer
            serializer_data = {
                'dataset': file_instance.id,
                'user': request.user.id,
                **config
            }

            serializer = ModelConfigSerializer(data=serializer_data)
            if not serializer.is_valid():
                return Response({
                    "error": "Validation error",
                    "details": serializer.errors
                }, status=400)

            # 6. Read and validate the dataset
            try:
                # Check file extension and read appropriately
                dataset.seek(0)

                if dataset.name.lower().endswith('.csv'):
                    df = pd.read_csv(dataset)
                elif dataset.name.lower().endswith(('.xls', '.xlsx')):
                    df = pd.read_excel(dataset)
                else:
                    return Response(
                        {"error": "Unsupported file format"},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                # Validate dataframe
                if df.empty or len(df.columns) == 0:
                    return Response(
                        {"error": "Uploaded file is empty or has no columns"},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                # Validate features and target exist in dataset
                missing_features = [f for f in config['features'] if f not in df.columns]
                if missing_features:
                    return Response({
                        "error": "Some features not found in dataset",
                        "missing_features": missing_features
                    }, status=400)

                if config['target_column'] not in df.columns:
                    return Response({
                        "error": f"Target column '{config['target_column']}' not found in dataset"
                    }, status=400)

                CLASSIFICATION_MODELS = {
                    'LogisticRegression', 'KNeighborsClassifier', 'DecisionTreeClassifier',
                    'RandomForestClassifier', 'SVC'
                }

                derived_problem_type = (
                    'classification' if config['model_type'] in CLASSIFICATION_MODELS
                    else 'regression'
                )
                config['problem_type'] = derived_problem_type

                # 7. Train the model
                feature_types, categorical_values, training_time, model, feature_encoder, scaler, target_encoder, accuracy = preprocess_and_train(
                    df,
                    config={
                        'features': config['features'],
                        'target': config['target_column'],
                        'encoder': config['encoder'],
                        'scaler': config['scaler'],
                        'test_size': float(config['test_size']),
                        'random_state': int(config['random_state']),
                        'model_type': config['model_type'],
                        'stratify': config.get('stratify', False),
                        'missing_value_strategy': config.get('missing_value_strategy', 'mean'),
                        'problem_type': config.get('problem_type'),
                        "parameters": clean_parameters(config.get("parameters", {}))
                    }
                )

                config['feature_types'] = feature_types
                config['categorical_values'] = categorical_values
                config['training_time'] = training_time

                # 8. Cache trained components
                model_cache_key = f'trained_model_{uuid.uuid4()}'
                encoder_cache_key = f'trained_encoder_{uuid.uuid4()}'
                scaler_cache_key = f'trained_scaler_{uuid.uuid4()}'
                target_encoder_cache_key = f'target_encoder_{uuid.uuid4()}'

                cache.set(model_cache_key, model, timeout=3600)
                cache.set(encoder_cache_key, feature_encoder, timeout=3600)
                cache.set(scaler_cache_key, scaler, timeout=3600)
                cache.set(target_encoder_cache_key, target_encoder, timeout=3600)

                # 9. Save config to DB
                serializer.validated_data['accuracy'] = accuracy

                # 10. Return response
                return Response({
                    'name': name,
                    'dataset': file_instance.id,
                    'config': {
                        'model_type': config['model_type'],
                        'features': config['features'],
                        'feature_types': config['feature_types'],
                        'categorical_values': config['categorical_values'],
                        'training_time': config['training_time'],
                        'target_column': config['target_column'],
                        'encoder': config['encoder'],
                        'scaler': config['scaler'],
                        'test_size': config['test_size'],
                        'random_state': config['random_state'],
                        'stratify': config.get('stratify', False),
                        'missing_value_strategy': config.get('missing_value_strategy', 'mean'),
                        'parameters': config.get('parameters', {}),
                        'problem_type': config.get('problem_type', ''),
                        'accuracy': accuracy
                    },
                    "file_status": "new" if created else "existing",
                    'accuracy': accuracy,
                    'model_cache_key': model_cache_key,
                    'encoder_cache_key': encoder_cache_key,
                    'scaler_cache_key': scaler_cache_key,
                    'target_encoder_cache_key': target_encoder_cache_key
                })

            except pd.errors.EmptyDataError:
                return Response(
                    {"error": "Uploaded file is empty or corrupt"},
                    status=status.HTTP_400_BAD_REQUEST
                )
                
            except Exception as e:
                return Response({"error": f"Model training failed: {str(e)}"}, status=400)

        except Exception as e:
            return Response({"error": f"Server error: {str(e)}"}, status=500)


class SaveModelView(APIView):
    """
    API endpoint for saving trained models to persistent storage.
    
    Handles serialization of trained models and associated preprocessing objects.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        """
        Save a trained model to persistent storage.
        
        Args:
            request: Django request object containing model cache keys and config
            
        Returns:
            Response: Serialized model data or error message
        """
        # Validate required fields
        required_fields = ['name', 'dataset', 'config', 'accuracy', 
                         'model_cache_key', 'encoder_cache_key', 
                         'scaler_cache_key', 'target_encoder_cache_key']
        
        for field in required_fields:
            if field not in request.data:
                return Response(
                    {'error': f'Missing required field: {field}'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        # Get cache keys
        model_cache_key = request.data.get('model_cache_key')
        encoder_cache_key = request.data.get('encoder_cache_key')
        scaler_cache_key = request.data.get('scaler_cache_key')
        target_encoder_cache_key = request.data.get('target_encoder_cache_key')

        config = request.data.get('config')
        dataset = request.data.get('dataset')
        name = request.data.get('name')
        accuracy = request.data.get('accuracy')  # This should be a numeric value now

        # Parse config if it's a string
        try:
            if isinstance(config, str):
                config = json.loads(config)
        except Exception as e:
            return Response({'error': f'Invalid config format: {str(e)}'}, status=400)

        # Format name
        if name:
            lst = name.split()
            lst1 = []
            for i in lst:
                i = i.capitalize()
                lst1.append(i)
            save_name = ' '.join(lst1)
        else:
            save_name = 'Untitled Model'

        # Retrieve objects from cache
        try:
            model = cache.get(model_cache_key)
            if not model:
                return Response(
                    {'error': 'Model not found in cache. Please train the model first.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            encoder = cache.get(encoder_cache_key)
            scaler = cache.get(scaler_cache_key)
            target_encoder = cache.get(target_encoder_cache_key)

        except Exception as e:
            return Response(
                {'error': f'Error retrieving from cache: {str(e)}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        # Save model file
        try:
            model_file_name = f'{name}_{uuid.uuid4().hex[:8]}.joblib'
            buffer = io.BytesIO()
            joblib.dump(model, buffer)
            buffer.seek(0)
            model_file_content = ContentFile(buffer.getvalue(), name=model_file_name)
        except Exception as e:
            return Response(
                {'error': f'Error saving model: {str(e)}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        # Save encoder file if exists
        encoder_file_content = None
        if encoder:
            try:
                encoder_file_name = f'{name}_encoder_{uuid.uuid4().hex[:8]}.joblib'
                buffer = io.BytesIO()
                joblib.dump(encoder, buffer)
                buffer.seek(0)
                encoder_file_content = ContentFile(buffer.getvalue(), name=encoder_file_name)
            except Exception as e:
                return Response(
                    {'error': f'Error saving encoder: {str(e)}'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )

        # Save scaler file if exists
        scaler_file_content = None
        if scaler:
            try:
                scaler_file_name = f'{name}_scaler_{uuid.uuid4().hex[:8]}.joblib'
                buffer = io.BytesIO()
                joblib.dump(scaler, buffer)
                buffer.seek(0)
                scaler_file_content = ContentFile(buffer.getvalue(), name=scaler_file_name)
            except Exception as e:
                return Response(
                    {'error': f'Error saving scaler: {str(e)}'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
            
        # Save target encoder file if exists
        target_encoder_content = None
        if target_encoder:
            try:
                target_encoder_name = f'{name}_target_encoder_{uuid.uuid4().hex[:8]}.joblib'
                buffer = io.BytesIO()
                joblib.dump(target_encoder, buffer)
                buffer.seek(0)
                target_encoder_content = ContentFile(buffer.getvalue(), name=target_encoder_name)
            except Exception as e:
                return Response(
                    {'error': f'Error saving target encoder: {str(e)}'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
            
        # Calculate accuracy value based on problem type
        accuracy_val = 0.0
        
        try:
            problem_type = config.get('problem_type', '')

            if isinstance(accuracy, (int, float)):
                accuracy_val = float(accuracy)
            elif isinstance(accuracy, str):
                try:
                    accuracy_val = float(accuracy)
                except (TypeError, ValueError):
                    accuracy_val = 0.0
            elif isinstance(accuracy, dict):
                # Fallback: try to extract from dict
                if problem_type == 'regression':
                    accuracy_val = float(accuracy.get('r2_score', 0.0))
                else:
                    accuracy_val = float(accuracy.get('accuracy_score', 0.0))
            else:
                accuracy_val = 0.0
                
            # Ensure classification accuracy is between 0 and 1
            accuracy_val = round(accuracy_val, 4)
            if problem_type != 'regression':
                accuracy_val = max(0.0, min(1.0, accuracy_val))
                
        except Exception as e:
            return Response(
                {'error': f'Error processing accuracy value: {str(e)}'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Save the model config
        try:
            config_obj = ModelConfig.objects.create(
                dataset_id=dataset,
                user=request.user,
                model_type=config.get('model_type'),
                features=config.get('features', []),
                feature_types=config.get('feature_types', {}),
                categorical_values=config.get('categorical_values', {}),
                training_time=config.get('training_time', 0),
                target_column=config.get('target_column'),
                encoder=config.get('encoder'),
                scaler=config.get('scaler'),
                test_size=float(config.get('test_size', 0.25)),
                random_state=config.get('random_state', 42),
                stratify=config.get('stratify', False),
                missing_value_strategy=config.get('missing_value_strategy', 'mean'),
                accuracy=accuracy_val,
                parameters=config.get("parameters", {}),
                problem_type=problem_type
            )
        except Exception as e:
            return Response(
                {'error': f'Failed to save model config: {str(e)}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        # Prepare data for serializer
        data = {
            "name": save_name,
            "user": request.user.id,
            "dataset": dataset,
            "algorithm": config_obj.model_type,
            "accuracy": accuracy_val,
            "config": config_obj.id,
            "model_file": model_file_content,
            "encoder_file": encoder_file_content,
            "scaler_file": scaler_file_content,
            "target_encoder": target_encoder_content
        }

        # Validate and save
        serializer = SaveModelSerializer(data=data)
        if serializer.is_valid():
            try:
                saved_model = serializer.save()
                return Response(serializer.data, status=status.HTTP_201_CREATED)
            except Exception as e:
                return Response(
                    {'error': f'Error saving to database: {str(e)}'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
        
        # Return detailed validation errors
        return Response(
            {'error': 'Validation failed', 'details': serializer.errors}, 
            status=status.HTTP_400_BAD_REQUEST
        )


    def get(self, request):
        """
        Retrieve all saved models for the authenticated user.
        
        Args:
            request: Django request object
            
        Returns:
            Response: List of serialized saved models
        """
        try:
            models = SavedModel.objects.filter(
                user=request.user, 
                is_active=True
            ).select_related(
                'dataset',
                'config'
            ).order_by('-created_at')
            
            serializer = SaveModelSerializer(models, many=True)
            return Response(serializer.data, status=status.HTTP_200_OK)
        except Exception as e:
            return Response(
                {'error': f'Error retrieving models: {str(e)}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class SavedModelDetailView(APIView):
    """
    API endpoint for managing individual saved models.
    
    Supports retrieving and deleting specific models.
    Handles associated file cleanup including:
    - Model files
    - Encoder files
    - Scaler files
    - Target encoder files
    - Uploaded dataset (if not used by other models)
    """
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        """
        Delete a saved model and its associated files.
        Also deletes the uploaded dataset if it's not used by any other models.
        
        Args:
            request: Django request object
            pk: Primary key of the model to delete
            
        Returns:
            Response: Success or error message
        """
        try:
            # Get model and verify ownership
            model = SavedModel.objects.get(pk=pk, user=request.user)
            config = model.config
            dataset = config.dataset if config else None

            # Delete associated files
            if model.model_file:
                model.model_file.delete()
            if model.encoder_file:
                model.encoder_file.delete()
            if model.scaler_file:
                model.scaler_file.delete()
            if model.target_encoder:
                model.target_encoder.delete()

            # Delete the model record
            model.delete()

            if config:
                config.delete()

            # Check if we should delete the dataset
            if dataset:
                # Count how many configs are using this dataset
                config_count = ModelConfig.objects.filter(dataset=dataset).count()
                
                # If this was the only config using the dataset, delete the dataset
                if config_count == 0:
                    # Delete the dataset file first
                    if dataset.dataset:
                        dataset.dataset.delete()
                    # Then delete the dataset record
                    dataset.delete()

            return Response(status=status.HTTP_204_NO_CONTENT)
            
        except SavedModel.DoesNotExist:
            return Response(
                {'error': 'Model not found or you don\'t have permission'},
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

class PredictionView(APIView):
    """
    API endpoint for making predictions with saved models.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        """
        Make a prediction using a saved model.
        
        Args:
            request: Django request object containing input data
            pk: Primary key of the model to use for prediction
            
        Returns:
            Response: Prediction result or error message
        """
        try:
            saved_model = SavedModel.objects.select_related('config').get(pk=pk, user=request.user)
            
            # Get the expected columns from the model's config
            expected_columns = saved_model.config.features
            
            # Process input data
            input_data = request.data
            features = []
            provided_columns = []
            
            # Handle dictionary input
            if 'inputs' in input_data and isinstance(input_data['inputs'], dict):
                input_dict = input_data['inputs']
                features = [input_dict.get(col) for col in expected_columns]
                provided_columns = expected_columns
            
            # Handle array input with columns
            elif 'values' in input_data and 'columns' in input_data:
                features = input_data['values']
                provided_columns = input_data['columns']
                
                # Create mapping from provided columns to expected columns
                input_dict = dict(zip(provided_columns, features))
                features = [input_dict.get(col) for col in expected_columns]
                provided_columns = expected_columns
            
            else:
                return Response(
                    {"error": "Invalid input format. Use either {'inputs': {}} or {'values': [], 'columns': []}"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Validate we have all required features
            missing_features = [col for col, val in zip(expected_columns, features) if val is None]
            if missing_features:
                return Response(
                    {"error": f"Missing required features: {', '.join(missing_features)}"},
                    status=status.HTTP_400_BAD_REQUEST
                )

            with saved_model.model_file.open('rb') as f:
                model = joblib.load(f)

            encoder = None
            if saved_model.encoder_file:
                with saved_model.encoder_file.open('rb') as f:
                    encoder = joblib.load(f)

            scaler = None
            if saved_model.scaler_file:
                with saved_model.scaler_file.open('rb') as f:
                    scaler = joblib.load(f)

            target_encoder = None
            if saved_model.target_encoder:
                with saved_model.target_encoder.open('rb') as f:
                    target_encoder = joblib.load(f)
            
            # Make prediction
            prediction = load_model_and_predict(
                model=model,
                features=features,
                columns=expected_columns,
                encoder=encoder,
                scaler=scaler,
                target_encoder=target_encoder
            )
            
            return Response({
                'prediction': prediction,
                'status': 'success'
            })

        except SavedModel.DoesNotExist:
            return Response(
                {"error": "Model not found or access denied"},
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            logger.error(f"Prediction error: {str(e)}", exc_info=True)
            return Response(
                {"error": f"Prediction failed: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

            

class ModelDownloadView(APIView):
    """
    API endpoint for downloading saved models as zip files.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        """
        Download a saved model and its associated files as a zip archive.
        
        Args:
            request: Django request object
            pk: Primary key of the model to download
            
        Returns:
            Response: Zip file download or error message
        """
        try:
            saved_model = SavedModel.objects.get(pk=pk, user=request.user)
            
            # Create filename using model name
            filename = f"{slugify(saved_model.name)}_{pk}.zip" 
            
            # Create in-memory zip
            zip_buffer = io.BytesIO()
            with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zip_file:
                # Add model file
                if saved_model.model_file:
                    with saved_model.model_file.open('rb') as f:
                        zip_file.writestr('model.joblib', f.read())
                
                if saved_model.encoder_file:
                    with saved_model.encoder_file.open('rb') as f:
                        zip_file.writestr('encoder.joblib', f.read())
                
                if saved_model.scaler_file:
                    with saved_model.scaler_file.open('rb') as f:
                        zip_file.writestr('scaler.joblib', f.read())
                
                if saved_model.target_encoder:
                    with saved_model.target_encoder.open('rb') as f:
                        zip_file.writestr('target_encoder.joblib', f.read())
            
            zip_buffer.seek(0)
            response = HttpResponse(zip_buffer, content_type='application/zip')
            
            # Set filename in header
            response['Content-Disposition'] = (
                f"attachment; "
                f"filename*=UTF-8''{quote(filename)};"
                f'filename="{filename}"'
            )
            return response
            
        except SavedModel.DoesNotExist:
            return Response({"error": "Model not found"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({"error": f"Download failed: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ExportScriptView(APIView):
    """
    API endpoint that returns a self-contained .py inference script
    for a saved model.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            saved_model = SavedModel.objects.select_related('config').get(
                pk=pk, user=request.user
            )
        except SavedModel.DoesNotExist:
            return Response(
                {"error": "Model not found"},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            from backend_app.ml.script_generator import build_script
            source = build_script(saved_model)
        except Exception as e:
            return Response(
                {"error": f"Failed to generate script: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        # Sanitize model name into a safe filename
        safe_name = slugify(saved_model.name or "model") or "model"
        filename = f"{safe_name}_predict.py"

        response = HttpResponse(source, content_type="text/x-python")
        response['Content-Disposition'] = (
            f"attachment; "
            f"filename*=UTF-8''{quote(filename)};"
            f'filename="{filename}"'
        )
        return response


class ExportNotebookView(APIView):
    """
    API endpoint returning a Jupyter notebook that reproduces the
    training pipeline for a saved model.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            saved_model = SavedModel.objects.select_related('config', 'dataset').get(
                pk=pk, user=request.user
            )
        except SavedModel.DoesNotExist:
            return Response(
                {"error": "Model not found"},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            from backend_app.ml.notebook_generator import notebook_to_bytes
            nb_bytes = notebook_to_bytes(saved_model)
        except Exception as e:
            return Response(
                {"error": f"Failed to generate notebook: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        safe_name = slugify(saved_model.name or "model") or "model"
        filename = f"{safe_name}.ipynb"

        response = HttpResponse(
            nb_bytes,
            content_type="application/x-ipynb+json",
        )
        response['Content-Disposition'] = (
            f"attachment; "
            f"filename*=UTF-8''{quote(filename)};"
            f'filename="{filename}"'
        )
        return response
    
class DashboardStats(APIView):
    """
    API endpoint for retrieving dashboard statistics about user's models.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        """
        Retrieve statistics about the authenticated user's models.

        Args:
            request: Django request object

        Returns:
            Response: Statistics including counts, averages, and distributions
        """
        queryset = SavedModel.objects.filter(user=request.user)
        total_models = queryset.count()
        active_models = queryset.filter(is_active=True).count()

        accuracy_stats = queryset.aggregate(
            avg_accuracy=Avg('accuracy'),
            avg_training_time=Avg('config__training_time'),
        )

        model_types = queryset.values('config__problem_type').annotate(
            count=Count('id')
        )

        recent_models = queryset.order_by('-created_at')[:3].values(
            'name',
            'config__problem_type',
            'accuracy',
            'created_at',
        )

        # ------------------------------------------------------------------
        # Performance bucketing
        # ------------------------------------------------------------------
        # Classification accuracy is stored as a fraction (0..1), so we
        # multiply by 100 to compare against percentage thresholds.
        # Regression R² is on a comparable 0..1 scale, so the same
        # multiplication keeps the units consistent.
        normalized_accuracy = Case(
            When(
                config__problem_type='classification',
                then=F('accuracy') * 100.0,
            ),
            When(
                config__problem_type='regression',
                then=F('accuracy') * 100.0,
            ),
            default=F('accuracy'),
            output_field=FloatField(),
        )

        performance = (
            queryset
            .annotate(normalized_accuracy=normalized_accuracy)
            .annotate(
                performance_range=Case(
                    When(normalized_accuracy__gt=90, then=Value('High (>90%)')),
                    When(normalized_accuracy__gt=80, then=Value('Good (80-90%)')),
                    When(normalized_accuracy__gt=70, then=Value('Fair (70-80%)')),
                    default=Value('Poor (<70%)'),
                    output_field=CharField(),
                )
            )
            .values('performance_range')
            .annotate(
                count=Count('id'),
                avg_accuracy=Avg('accuracy'),
            )
            .order_by('-avg_accuracy')
        )

        # ------------------------------------------------------------------
        # Normalized average accuracy for the frontend metric card
        # ------------------------------------------------------------------
        # avg_accuracy from the raw aggregate is a mix of fractions and
        # raw R² values. Since all models here multiply by 100 above to
        # compare against percentage thresholds, we return the same
        # normalized value so the "Avg Accuracy" tile reads 79.7% not 0.8%.
        raw_avg_accuracy = accuracy_stats['avg_accuracy'] or 0
        normalized_avg_accuracy = float(raw_avg_accuracy) * 100.0

        return Response({
            'total_models': total_models,
            'active_models': active_models,
            'avg_accuracy': normalized_avg_accuracy,
            'avg_training_time': float(accuracy_stats['avg_training_time'] or 0),
            'model_types': {
                item['config__problem_type'].lower(): item['count']
                for item in model_types
                if item['config__problem_type']
            },
            'recent_activity': list(recent_models),
            'performance_distribution': list(performance),
        })

    
def calculate_dataset_hash(dataset):
    """
    Calculate SHA256 hash of a dataset file for deduplication.
    
    Args:
        dataset: File object to hash
        
    Returns:
        str: Hex digest of the file's SHA256 hash
    """
    hasher = hashlib.sha256()
    for chunk in dataset.chunks():
        hasher.update(chunk)
    return hasher.hexdigest()


def clean_parameters(params):
    """
    Clean model parameters by removing empty values and converting numbers.
    
    Args:
        params: Dictionary of model parameters
        
    Returns:
        dict: Cleaned parameters dictionary
    """
    cleaned = {}
    for k, v in params.items():
        if v in [None, ""]:
            continue
        try:
            cleaned[k] = int(v) if str(v).isdigit() else float(v)
        except ValueError:
            cleaned[k] = v 
    return cleaned