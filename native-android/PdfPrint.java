package android.print;

import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.IOException;

public class PdfPrint {

    private final PrintAttributes printAttributes;

    public interface CallbackPrint {
        void success(String path);
        void onFailure(String errMsg);
    }

    public PdfPrint(PrintAttributes printAttributes) {
        this.printAttributes = printAttributes;
    }

    public void print(
            final PrintDocumentAdapter printAdapter,
            final File directory,
            final String fileName,
            final CallbackPrint callback
    ) {
        if (!directory.exists() && !directory.mkdirs()) {
            callback.onFailure("Could not create output directory: " + directory.getAbsolutePath());
            return;
        }

        final File outputFile = new File(directory, fileName);

        printAdapter.onLayout(
                null,
                printAttributes,
                null,
                new PrintDocumentAdapter.LayoutResultCallback() {
                    @Override
                    public void onLayoutFinished(PrintDocumentInfo info, boolean changed) {
                        ParcelFileDescriptor pfd = getOutputFileDescriptor(outputFile);
                        if (pfd == null) {
                            callback.onFailure("Could not open PDF file descriptor for writing.");
                            return;
                        }

                        printAdapter.onWrite(
                                new PageRange[]{PageRange.ALL_PAGES},
                                pfd,
                                new CancellationSignal(),
                                new PrintDocumentAdapter.WriteResultCallback() {
                                    @Override
                                    public void onWriteFinished(PageRange[] pages) {
                                        closeQuietly(pfd);
                                        if (outputFile.exists() && outputFile.length() > 0) {
                                            callback.success(outputFile.getAbsolutePath());
                                        } else {
                                            callback.onFailure("Generated PDF file is empty.");
                                        }
                                    }

                                    @Override
                                    public void onWriteFailed(CharSequence error) {
                                        closeQuietly(pfd);
                                        callback.onFailure(error != null ? error.toString() : "PDF write failed.");
                                    }

                                    @Override
                                    public void onWriteCancelled() {
                                        closeQuietly(pfd);
                                        callback.onFailure("PDF export was cancelled.");
                                    }
                                }
                        );
                    }

                    @Override
                    public void onLayoutFailed(CharSequence error) {
                        callback.onFailure(error != null ? error.toString() : "PDF layout failed.");
                    }

                    @Override
                    public void onLayoutCancelled() {
                        callback.onFailure("PDF layout was cancelled.");
                    }
                },
                null
        );
    }

    private ParcelFileDescriptor getOutputFileDescriptor(File file) {
        try {
            if (file.exists()) {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
            if (!file.createNewFile()) {
                return null;
            }
            return ParcelFileDescriptor.open(
                    file,
                    ParcelFileDescriptor.MODE_CREATE
                            | ParcelFileDescriptor.MODE_READ_WRITE
                            | ParcelFileDescriptor.MODE_TRUNCATE
            );
        } catch (IOException e) {
            return null;
        }
    }

    private void closeQuietly(ParcelFileDescriptor pfd) {
        if (pfd != null) {
            try {
                pfd.close();
            } catch (IOException ignored) {
            }
        }
    }
}
