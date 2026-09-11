"""
Machine Learning Utility Functions

This module provides core functionality for:
- Reading and preprocessing datasets
- Training machine learning models
- Evaluating model performance
- Making predictions with trained models
"""

import pandas as pd
import numpy as np
from sklearn import preprocessing, model_selection, linear_model, neighbors, tree, ensemble, svm, metrics
import joblib
import traceback
import time
import os


def read_file(file):
    """
    Read a dataset file (CSV or Excel) into a pandas DataFrame.

    Args:
        file: Django UploadedFile or any file-like object with a `.name` attribute.

    Returns:
        pd.DataFrame: Loaded dataset.

    Raises:
        ValueError: If the file type is unsupported or the file cannot be parsed.
    """
    ext = os.path.splitext(getattr(file, 'name', ''))[1].lower()
    file.seek(0)
    try:
        if ext == '.csv':
            df = pd.read_csv(file)
        elif ext in ('.xlsx', '.xls'):
            df = pd.read_excel(file)
        else:
            raise ValueError(
                f"Unsupported file type: '{ext or 'unknown'}'. "
                f"Please upload a .csv or .xlsx file."
            )
    except (pd.errors.ParserError, pd.errors.EmptyDataError, UnicodeDecodeError) as e:
        raise ValueError(f"Could not read file: {str(e)}")

    if df.empty:
        raise ValueError("Uploaded file contains no data.")

    return df


def infer_feature_type(series, max_categorical_ratio=0.05, max_categorical_abs=20):
    """
    Classify a column as 'categorical' or 'numerical'.

    Rules:
        - Non-numeric dtype -> always categorical.
        - Numeric dtype -> categorical only if the unique count is small both
          in absolute terms (<= max_categorical_abs) AND relative to row count
          (ratio <= max_categorical_ratio).

    The dual check avoids marking genuinely continuous columns as categorical
    on small datasets, while still catching low-cardinality numeric codes
    (like 0/1 flags or small integer categories).
    """
    if series.dtype == 'O' or series.dtype.name == 'category':
        return 'categorical'

    if not np.issubdtype(series.dtype, np.number):
        return 'categorical'

    n = len(series)
    if n == 0:
        # Empty column — safest default so downstream code doesn't divide by zero.
        return 'categorical'

    nunique = series.nunique()

    # Absolute floor: never classify as categorical when there are
    # too many distinct values, regardless of ratio.
    if nunique > max_categorical_abs:
        return 'numerical'

    ratio = nunique / n
    if ratio <= max_categorical_ratio or nunique <= 5:
        return 'categorical'

    return 'numerical'


def _impute_missing_values(df, strategy='mean'):
    """
    Fill missing values in a DataFrame.

    Args:
        df: DataFrame to impute (mutated in place).
        strategy: 'mean' or 'median' — used for numeric columns.
                  Categorical columns always use the mode.

    Returns:
        The same DataFrame with missing values filled.
    """
    numeric_cols = df.select_dtypes(exclude=['object']).columns
    for col in numeric_cols:
        if strategy == 'median':
            fill_value = df[col].median()
        else:
            fill_value = df[col].mean()

        # If the column is entirely NaN, mean/median is NaN — fall back to 0
        if pd.isna(fill_value):
            fill_value = 0

        df[col] = df[col].fillna(fill_value)

    for col in df.select_dtypes(include=['object']).columns:
        mode_series = df[col].mode()
        fill_value = mode_series.iloc[0] if not mode_series.empty else ''
        df[col] = df[col].fillna(fill_value)

    return df


def preprocess_and_train(df, config):
    """
    Complete machine learning pipeline from preprocessing to model training.

    Args:
        df: Input DataFrame containing the dataset.
        config: Dictionary containing training configuration with keys:
            - features: List of feature column names.
            - target: Target column name.
            - encoder: 'LabelEncoder' or 'OneHotEncoder'.
            - scaler: 'StandardScaler' or 'MinMaxScaler'.
            - test_size: Fraction of data to use for testing.
            - random_state: Random seed for reproducibility.
            - model_type: Type of model to train.
            - problem_type: 'classification' or 'regression'.
            - parameters: Dictionary of model hyperparameters.
            - stratify: Whether to use stratified splitting (classification only).
            - missing_value_strategy: 'mean' or 'median' for numeric columns.
            - column_type_overrides: Optional dict mapping column names to
              'numeric' or 'categorical'. Overrides auto-detection for that
              column's treatment in the pipeline.

    Returns:
        tuple: (feature_types, categorical_values, training_time, model,
                feature_encoder, scaler, target_encoder, accuracy)

    Raises:
        ValueError: If training fails or invalid configuration.
    """
    try:
        df_processed = df.copy()
        features = config['features']
        target = config['target']

        # Missing value strategy from user config (mean | median)
        missing_strategy = config.get('missing_value_strategy', 'mean')
        if missing_strategy not in ('mean', 'median'):
            missing_strategy = 'mean'

        # Track feature types and categorical unique values.
        # categorical_values is what the prediction form uses to render dropdowns.
        feature_types = {}
        categorical_values = {}

        start_time = time.time()

                # User-supplied type overrides. Keys are column names; values are
        # 'numeric' or 'categorical'. Anything not listed falls back to the
        # automatic `infer_feature_type` result.
        overrides = config.get('column_type_overrides') or {}

        for col in features:
            auto_type = infer_feature_type(df[col])
            override = overrides.get(col)

            # Accept only valid override values, otherwise use auto.
            if override in ('numeric', 'categorical'):
                feature_types[col] = override
            else:
                feature_types[col] = auto_type

            # Normalize internal naming: "numeric" in the API maps to
            # "numerical" internally to stay consistent with existing code
            # that reads feature_types[...] == 'numerical'.
            if feature_types[col] == 'numeric':
                feature_types[col] = 'numerical'

            if feature_types[col] == 'categorical':
                unique_vals = [
                    x for x in df[col].dropna().unique()
                    if not (isinstance(x, str)) or x.strip() != ''
                ]
                categorical_values[col] = unique_vals if unique_vals else None
            else:
                feature_types[col] = 'numerical'

        # Initialize encoder based on user choice.
        # NOTE: the encoder object is created empty here; the actual fit
        # happens after the train/test split so that we never leak test data
        # into the encoder's learned vocabulary.
        feature_encoder = None
        if config['encoder'] == 'LabelEncoder':
            # Placeholder; actual encoders are per-column dicts built below.
            feature_encoder = preprocessing.LabelEncoder()
        elif config['encoder'] == 'OneHotEncoder':
            feature_encoder = preprocessing.OneHotEncoder(
                handle_unknown='ignore', sparse_output=False
            )

        # Initialize scaler based on user choice.
        scaler = None
        if config['scaler'] == 'StandardScaler':
            scaler = preprocessing.StandardScaler()
        elif config['scaler'] == 'MinMaxScaler':
            scaler = preprocessing.MinMaxScaler()

        # Handle missing values with the user-selected strategy.
        df_processed = _impute_missing_values(df_processed, strategy=missing_strategy)

        # Remove outliers from numerical features.
        # NOTE: outlier bounds are computed on the full dataset before splitting.
        # This is a documented simplification; for production pipelines the
        # IQR bounds should be derived on X_train only and applied to X_test.
        numerical_cols = df_processed.select_dtypes(exclude=['object']).columns
        df_processed = safe_remove_outliers(
            df_processed, numerical_cols, target_col=config['target']
        )

        # Split into features and target.
        X = df_processed.loc[:, features]
        y = df_processed[target]

        # Encode the target if it is categorical or boolean.
        target_encoder = None
        if len(y) > 0 and (
            y.dtype == 'O' or y.dtype == bool or np.issubdtype(y.dtype, np.bool_)
        ):
            target_encoder = preprocessing.LabelEncoder()
            y = target_encoder.fit_transform(y)
            y = y.astype(int)

        # Sanity check: at least two classes for classification.
        unique_classes = np.unique(y)
        if len(unique_classes) < 2:
            raise ValueError(
                "Target column must contain at least two unique classes."
            )

        # Optional stratified split.
        stratify = y if config.get('stratify', False) and len(unique_classes) > 1 else None

        X_train, X_test, y_train, y_test = model_selection.train_test_split(
            X, y,
            test_size=config['test_size'],
            random_state=config['random_state'],
            stratify=stratify,
        )

        # --- Split info for visualization ---
        # Captures the actual train/test sizes after the split, plus a
        # per-class breakdown when this is a classification task.
        # This is what the frontend uses to draw the split bar and (for
        # classification) the class distribution table.
        split_info = {
            'train_count': int(len(y_train)),
            'test_count': int(len(y_test)),
            'total_count': int(len(y_train) + len(y_test)),
            'test_size': float(config['test_size']),
            'stratified': bool(stratify is not None),
            'class_distribution': {},
        }

        if config.get('problem_type') == 'classification':
            try:
                # Count rows per class in each split. y_train and y_test
                # are already label-encoded integers at this point.
                train_series = pd.Series(y_train)
                test_series = pd.Series(y_test)

                train_counts = train_series.value_counts().to_dict()
                test_counts = test_series.value_counts().to_dict()

                # Union of class keys so no class is missed
                all_classes = sorted(set(train_counts.keys()) | set(test_counts.keys()))

                # Map encoded integer back to original class label if a
                # target encoder exists — this makes the table readable.
                for cls in all_classes:
                    label = str(cls)
                    if target_encoder is not None:
                        try:
                            label = str(target_encoder.inverse_transform([cls])[0])
                        except Exception:
                            label = str(cls)

                    split_info['class_distribution'][label] = {
                        'train': int(train_counts.get(cls, 0)),
                        'test': int(test_counts.get(cls, 0)),
                        'total': int(train_counts.get(cls, 0) + test_counts.get(cls, 0)),
                    }
            except Exception as e:
                print(f"Couldn't build class_distribution: {str(e)}")
                split_info['class_distribution'] = {}

        # --- Categorical feature encoding ---
        # We track `categorical_cols` and remember the final column layout
        # so the prediction path can reproduce it exactly.
        categorical_cols = X_train.select_dtypes(include=['object']).columns.tolist()
        num_cols = X_train.select_dtypes(exclude=['object']).columns.tolist()

                # The name list that will be attached to the model's feature importances.
        # It must match the model's column count *after* encoding.
        # Default: the original feature names (used for LabelEncoder and no-encoder cases).
       
        model_feature_names = list(features)

        if feature_encoder is not None:
            if isinstance(feature_encoder, preprocessing.LabelEncoder):
                # Fit one LabelEncoder per categorical column.
                # Store them as a dict so prediction can replay per-column.
                label_encoders = {}
                for col in categorical_cols:
                    le = preprocessing.LabelEncoder()
                    X_train[col] = le.fit_transform(X_train[col])
                    classes_list = list(le.classes_)
                    # Unknown categories at test time map to a sentinel = num classes
                    X_test[col] = X_test[col].map(
                        lambda x: le.transform([x])[0] if x in classes_list else len(classes_list)
                    )
                    label_encoders[col] = le
                feature_encoder = label_encoders
                # LabelEncoder keeps the original column shape — one column per feature.

            else:
                # OneHotEncoder: fit on all categorical columns at once,
                # then horizontally stack numeric + one-hot encoded blocks.
                X_train_cat = feature_encoder.fit_transform(X_train[categorical_cols])
                X_test_cat = feature_encoder.transform(X_test[categorical_cols])

                X_train = np.hstack([X_train[num_cols].values, X_train_cat])
                X_test = np.hstack([X_test[num_cols].values, X_test_cat])

                # Build the expanded feature-name list matching the model's
                # post-encoding column layout: [numeric_cols..., onehot_cols...].
                try:
                    onehot_names = list(
                        feature_encoder.get_feature_names_out(categorical_cols)
                    )
                except Exception:
                    # Fallback if sklearn can't produce names for some reason.
                    onehot_names = [f"oh_{i}" for i in range(X_train_cat.shape[1])]
                model_feature_names = list(num_cols) + onehot_names

        # --- Scaling ---
        if scaler is not None:
            X_train = scaler.fit_transform(X_train)
            X_test = scaler.transform(X_test)

        # --- Model selection ---
        model_map = {
            'LinearRegression': linear_model.LinearRegression,
            'LogisticRegression': linear_model.LogisticRegression,
            'KNeighborsRegressor': neighbors.KNeighborsRegressor,
            'KNeighborsClassifier': neighbors.KNeighborsClassifier,
            'DecisionTreeRegressor': tree.DecisionTreeRegressor,
            'DecisionTreeClassifier': tree.DecisionTreeClassifier,
            'RandomForestRegressor': ensemble.RandomForestRegressor,
            'RandomForestClassifier': ensemble.RandomForestClassifier,
            'SVC': svm.SVC,
            'SVR': svm.SVR,
            'Ridge': linear_model.Ridge,
        }

        model = model_map[config['model_type']](**config.get('parameters', {}))
        model.fit(X_train, y_train)

        # --- Evaluation ---
        predictions = model.predict(X_test)
        if len(predictions) > 0 and isinstance(predictions[0], (bool, np.bool_)):
            predictions = predictions.astype(int)

        end_time = time.time()
        training_time = round(end_time - start_time, 2)

        accuracy = evaluate_model(
            y_test, predictions, config['problem_type'], features, model,
            feature_names_override=model_feature_names,
            X_test=X_test,
        )

        accuracy['split_info'] = split_info

        return (
            feature_types,
            categorical_values,
            training_time,
            model,
            feature_encoder,
            scaler,
            target_encoder,
            accuracy,
        )

    except Exception as e:
        traceback.print_exc()
        raise ValueError(f"Model training failed: {str(e)}")


def evaluate_model(y_test, prediction, problem_type, features, model,
                   feature_names_override=None, X_test=None):
    """
    Evaluate model performance and generate metrics.

    Args:
        y_test: True target values.
        prediction: Model predictions.
        problem_type: 'classification' or 'regression'.
        features: List of feature names.
        model: Trained model object.
        feature_names_override: Optional expanded list of column names matching
            the model's post-encoding shape. When provided, feature importance
            labels use this list instead of `features`.
        X_test: Optional preprocessed test features. Required to compute the
            ROC curve for binary classification; ignored otherwise.

    Returns:
        dict: Dictionary containing evaluation metrics and feature importance.
    """
    # Normalize booleans to integers for scikit-learn metrics.
    if y_test.dtype == bool or np.issubdtype(y_test.dtype, np.bool_):
        y_test = y_test.astype(int)
    if len(prediction) > 0 and isinstance(prediction[0], (bool, np.bool_)):
        prediction = prediction.astype(int)

    accuracy = {}

    if problem_type == 'classification':
        accuracy['accuracy_score'] = metrics.accuracy_score(y_test, prediction)
        accuracy['precision'] = metrics.precision_score(
            y_test, prediction, average='weighted', zero_division=0
        )
        accuracy['recall'] = metrics.recall_score(
            y_test, prediction, average='weighted', zero_division=0
        )
        accuracy['f1_score'] = metrics.f1_score(
            y_test, prediction, average='weighted', zero_division=0
        )

        # Confusion matrix with readable class labels.
        unique_classes = sorted(np.unique(y_test))
        accuracy['confusion_matrix'] = {
            'matrix': metrics.confusion_matrix(
                y_test, prediction, labels=unique_classes
            ).tolist(),
            'labels': [str(cls) for cls in unique_classes],
        }
        accuracy['classification_report'] = metrics.classification_report(
            y_test, prediction, output_dict=True, zero_division=0
        )

        # --- ROC / AUC (binary only) ---
        # Only attempt when:
        #   - there are exactly 2 classes
        #   - the preprocessed test set was provided
        #   - the model exposes probabilities or a decision function
        if len(unique_classes) == 2 and X_test is not None:
            try:
                # Prefer calibrated probabilities; fall back to decision_function
                # (SVC without probability=True exposes only this).
                if hasattr(model, 'predict_proba'):
                    y_score = model.predict_proba(X_test)[:, 1]
                elif hasattr(model, 'decision_function'):
                    y_score = model.decision_function(X_test)
                else:
                    y_score = None

                if y_score is not None:
                    fpr, tpr, _ = metrics.roc_curve(y_test, y_score)
                    auc = metrics.roc_auc_score(y_test, y_score)

                    accuracy['roc_curve'] = {
                        'fpr': [float(v) for v in fpr],
                        'tpr': [float(v) for v in tpr],
                        'auc': float(auc),
                    }
            except Exception as e:
                # ROC is a bonus metric — never let it fail training.
                print(f"Couldn't compute ROC curve: {str(e)}")

    else:
        accuracy['r2_score'] = metrics.r2_score(y_test, prediction)
        accuracy['mean_squared_error'] = metrics.mean_squared_error(y_test, prediction)
        accuracy['mean_absolute_error'] = metrics.mean_absolute_error(y_test, prediction)
        accuracy['root_mean_squared_error'] = float(
            np.sqrt(metrics.mean_squared_error(y_test, prediction))
        )

        # --- Actual vs Predicted pairs for diagnostics ---
        # Sample up to 500 pairs to keep the response payload light.
        # A fixed seed makes the sample reproducible across retrains with
        # the same random_state.
        try:
            y_true_arr = np.asarray(y_test).ravel()
            y_pred_arr = np.asarray(prediction).ravel()
            n = len(y_true_arr)

            if n > 0:
                max_points = 500
                if n > max_points:
                    rng = np.random.default_rng(seed=42)
                    idx = rng.choice(n, size=max_points, replace=False)
                    y_true_sampled = y_true_arr[idx]
                    y_pred_sampled = y_pred_arr[idx]
                else:
                    y_true_sampled = y_true_arr
                    y_pred_sampled = y_pred_arr

                accuracy['predictions_vs_actual'] = [
                    {'actual': float(a), 'predicted': float(p)}
                    for a, p in zip(y_true_sampled, y_pred_sampled)
                ]
            else:
                accuracy['predictions_vs_actual'] = []
        except Exception as e:
            print(f"Couldn't build predictions_vs_actual: {str(e)}")
            accuracy['predictions_vs_actual'] = []

    # --- Feature importance ---
    # `feature_names_override` (when provided) is the expanded list of column
    # names that matches the model's post-encoding shape. It is produced by
    # `preprocess_and_train` after the encoder is fit — this guarantees the
    # labels and values lists returned here have the same length.
    base_labels = list(feature_names_override or features)

    feature_importance = {
        'labels': base_labels,
        'values': [0] * len(base_labels),
    }

    try:
        if hasattr(model, 'feature_importances_'):
            values = model.feature_importances_.tolist()

        elif hasattr(model, 'coef_'):
            coef = np.abs(model.coef_)
            # Multiclass linear models return 2D coef_ — reduce to 1D
            # by averaging across classes so the frontend gets a flat list.
            if coef.ndim > 1:
                coef = coef.mean(axis=0)
            values = coef.ravel().tolist()

        else:
            values = None

        if values is not None:
            # Guard: if the model's importance count doesn't match the label
            # list we have, fall back to generic labels of the correct length.
            # This shouldn't happen with the current pipeline, but protects
            # against future encoder changes.
            if len(values) != len(base_labels):
                base_labels = [f"f{i}" for i in range(len(values))]
                feature_importance['labels'] = base_labels

            feature_importance['values'] = values

    except Exception as e:
        print(f"Couldn't get feature importance: {str(e)}")

    accuracy['feature_importance'] = feature_importance

    return accuracy

def safe_remove_outliers(df, cols, target_col=None, min_keep_ratio=0.5):
    """
    Remove outliers from numerical columns using the IQR method.

    Iterates through the given columns and drops rows that fall outside
    the 1.5 * IQR bounds. If a drop would leave fewer than `min_keep_ratio`
    of the original rows, the iteration stops early to avoid starving the
    dataset. This is especially important for wide datasets where each
    column's outlier filter compounds.

    Args:
        df: Input DataFrame.
        cols: Iterable of numeric column names to check.
        target_col: Optional target column to exclude from filtering.
        min_keep_ratio: Minimum fraction of rows to keep (default 0.5).

    Returns:
        pd.DataFrame: Filtered DataFrame.
    """
    if target_col is not None and target_col in cols:
        cols = [col for col in cols if col != target_col]

    original_len = len(df)
    min_keep = int(original_len * min_keep_ratio)

    for col in cols:
        q1 = df[col].quantile(0.25)
        q3 = df[col].quantile(0.75)
        iqr = q3 - q1
        lower_bound = q1 - (1.5 * iqr)
        upper_bound = q3 + (1.5 * iqr)

        candidate = df[(df[col] >= lower_bound) & (df[col] <= upper_bound)]

        # Stop further removal if we'd dip below the minimum keep threshold.
        if len(candidate) < min_keep:
            break

        df = candidate

    return df


def load_model_and_predict(model, features, columns, encoder, scaler, target_encoder):
    """
    Load a trained model and make predictions on new data.

    This function reproduces the training-time preprocessing pipeline
    step by step, so inference is consistent with how the model was fit.

    Args:
        model: Trained sklearn model.
        features: List of feature values (in the same order as `columns`).
        columns: List of original feature column names.
        encoder: Feature encoder object or per-column LabelEncoder dict.
        scaler: Fitted scaler (StandardScaler / MinMaxScaler) or None.
        target_encoder: Fitted LabelEncoder for the target or None.

    Returns:
        Prediction result (scalar, list, or numpy array depending on model).

    Raises:
        ValueError: If prediction fails or inputs are invalid.
    """
    try:
        # Build a single-row DataFrame matching training-time columns.
        input_df = pd.DataFrame([features], columns=columns)

        # Coerce numeric-looking strings to float so scalers and models
        # receive correctly-typed inputs. Categorical columns stay as-is.
        for col in input_df.columns:
            coerced = pd.to_numeric(input_df[col], errors='coerce')
            if coerced.notna().all():
                input_df[col] = coerced

        processed_df = input_df.copy()

        # --- Missing value handling ---
        # For a single-row prediction, mean/median/mode cannot be computed
        # meaningfully. We fill numeric NaNs with 0 and categorical NaNs
        # with an empty string, matching the "unknown" branch used below.
        for col in processed_df.select_dtypes(include=['float64', 'float32', 'int64', 'int32']):
            processed_df[col] = processed_df[col].fillna(0)

        for col in processed_df.select_dtypes(include=['object']):
            processed_df[col] = processed_df[col].fillna('')

        # --- Categorical encoding ---
        # Two paths: per-column LabelEncoder dict, or a single OneHotEncoder.
        if encoder is not None:
            if isinstance(encoder, dict):
                # Per-column LabelEncoders — apply each to its column.
                for col in processed_df.select_dtypes(include=['object']):
                    if col in encoder:
                        le = encoder[col]
                        classes_list = list(le.classes_)
                        processed_df[col] = processed_df[col].map(
                            lambda x: le.transform([x])[0] if x in classes_list else len(classes_list)
                        )

            else:
                # OneHotEncoder — must reproduce the training-time layout:
                # [numeric columns ..., one-hot encoded categorical columns ...]
                cat_cols = processed_df.select_dtypes(include=['object']).columns.tolist()
                num_cols = processed_df.select_dtypes(exclude=['object']).columns.tolist()

                if cat_cols:
                    # Encoder was fit on the categorical block as a whole,
                    # so transform the whole block at once to preserve order.
                    cat_encoded = encoder.transform(processed_df[cat_cols])

                    # Combine numeric + one-hot blocks in the same order used
                    # during training (hstack with numeric first).
                    if num_cols:
                        processed_df = np.hstack([
                            processed_df[num_cols].values,
                            cat_encoded,
                        ])
                    else:
                        processed_df = cat_encoded
                else:
                    # No categorical columns present at inference — just
                    # ensure we emit a numpy array so later steps are uniform.
                    processed_df = processed_df.values

        # --- Scaling ---
        # If the encoder returned a numpy array, build a DataFrame so the
        # scaler can reference columns by position and produce consistent
        # output regardless of dtype.
        if scaler is not None:
            if isinstance(processed_df, np.ndarray):
                # Wrap in a DataFrame with positional column names so the
                # scaler operates on the exact layout we passed during fit.
                processed_df = pd.DataFrame(
                    processed_df,
                    columns=[f"f{i}" for i in range(processed_df.shape[1])],
                )

            if hasattr(scaler, 'feature_names_in_'):
                numeric_cols = list(scaler.feature_names_in_)
            else:
                numeric_cols = processed_df.columns.tolist()

            scaled_array = scaler.transform(processed_df[numeric_cols])
            processed_df = pd.DataFrame(scaled_array, columns=numeric_cols)

        # --- Final feature matrix ---
        final_features = processed_df.values if isinstance(processed_df, pd.DataFrame) else processed_df
        if final_features.ndim == 1:
            final_features = final_features.reshape(1, -1)

        # --- Predict ---
        prediction = model.predict(final_features)

        # Round float predictions BEFORE inverse transform (regression outputs).
        # Classification labels are untouched here.
        if np.issubdtype(np.array(prediction).dtype, np.floating):
            prediction = np.round(prediction, 2)

        # Inverse transform for classification (map integer codes back to labels).
        if target_encoder is not None:
            prediction = target_encoder.inverse_transform(prediction)

        return prediction

    except Exception as e:
        raise ValueError(f"Prediction failed: {str(e)}")